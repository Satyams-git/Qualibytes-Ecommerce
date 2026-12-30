# 🛍️ QualiBytesShop — End-to-End DevOps Project

QualiBytesShop is an online shop (Next.js, TypeScript, MongoDB). In this project you take it **from source code to a live HTTPS website on AWS**, step by step, and you run it the way a company runs production.

When you finish, you will have:

- the shop running on a Kubernetes cluster (AWS EKS) in **two environments**: `dev` and `prod`, each with its own domain, database and passwords
- **pull request checks** and **branch protection**: nothing reaches `main` without passing tests
- a Jenkins pipeline that tests, builds, scans and publishes the app on every merge, and deploys it to **dev** by itself
- a **promotion** step that moves a tested version from dev to prod through a reviewed pull request
- Argo CD that deploys every change from Git (GitOps)
- passwords stored in **AWS Secrets Manager**, never in Git
- **nightly MongoDB backups** to S3, and a tested restore
- Grafana dashboards, **alerts in Slack** and **searchable logs** (Loki)
- a **load test** that shows the autoscaler adding pods

| Topic | Tool | Where in this repository |
|---|---|---|
| Containers | Docker (multi-stage build) | `Dockerfile`, `scripts/Dockerfile.migration` |
| Local environment | Docker Compose | `docker-compose.yml` |
| Infrastructure as Code | Terraform | `terraform/` |
| Cloud | AWS (VPC, EKS, EC2, IAM, S3, Secrets Manager) | `terraform/` |
| Pull request checks | GitHub Actions + branch protection | `.github/workflows/pr-checks.yml` |
| Continuous Integration (CI) | Jenkins + shared library | `Jenkinsfile`, [jenkins-shared-library](https://github.com/Satyams-git/jenkins-shared-library) |
| Testing | Jest unit tests | `tests/` |
| Security scanning | Trivy | `Jenkinsfile` (Security Scan stage) |
| Kubernetes | StatefulSet, Deployment, Job, CronJob, Service, HPA, probes | `kubernetes/base/` |
| Environments | Kustomize overlays (dev, prod) | `kubernetes/overlays/` |
| HTTPS | NGINX Ingress, cert-manager, Let's Encrypt | `kubernetes/base/10-ingress.yaml`, `kubernetes/cluster/cluster-issuer.yaml` |
| Continuous Delivery (CD) / GitOps | Argo CD | `argocd/` |
| Secrets | External Secrets Operator + AWS Secrets Manager | `kubernetes/base/05-external-secret.yaml`, `scripts/create-aws-secrets.sh` |
| Backups | CronJob + S3 | `kubernetes/base/13-mongodb-backup.yaml`, `scripts/restore-mongodb.sh` |
| Package manager for Kubernetes | Helm | Steps 5 and 6 |
| Monitoring and alerts | Prometheus, Grafana, Alertmanager → Slack | `monitoring/` |
| Logs | Grafana Loki + Grafana Alloy | `logging/` |
| Load testing | k6 | `loadtest/` |

---

## Table of contents

1. [The big picture](#the-big-picture)
2. [Words you will see](#words-you-will-see)
3. [Repository layout](#repository-layout)
4. [Before you start](#before-you-start)
5. [Progress checklist](#progress-checklist)
6. [Step 0 — Fork and personalise](#step-0--fork-and-personalise)
7. [Step 1 — Run the app on your machine (Docker Compose)](#step-1--run-the-app-on-your-machine-docker-compose)
8. [Step 2 — Create the AWS infrastructure (Terraform)](#step-2--create-the-aws-infrastructure-terraform)
9. [Step 3 — Set up Jenkins (CI) and pull request checks](#step-3--set-up-jenkins-ci-and-pull-request-checks)
10. [Step 4 — Connect kubectl to the cluster](#step-4--connect-kubectl-to-the-cluster)
11. [Step 5 — Install the cluster add-ons (Helm)](#step-5--install-the-cluster-add-ons-helm)
12. [Step 6 — Secrets in AWS Secrets Manager](#step-6--secrets-in-aws-secrets-manager)
13. [Step 7 — Deploy dev and prod (Argo CD)](#step-7--deploy-dev-and-prod-argo-cd)
14. [Step 8 — Domains and HTTPS](#step-8--domains-and-https)
15. [Step 9 — The full release flow: dev, then prod](#step-9--the-full-release-flow-dev-then-prod)
16. [Step 10 — Monitoring and Slack alerts](#step-10--monitoring-and-slack-alerts)
17. [Step 11 — Logs (Loki)](#step-11--logs-loki)
18. [Step 12 — Backups and restore](#step-12--backups-and-restore)
19. [Step 13 — Load test](#step-13--load-test)
20. [Troubleshooting](#troubleshooting)
21. [Teardown — delete everything](#teardown--delete-everything)
22. [Upgrading from the single-environment version](#upgrading-from-the-single-environment-version)
23. [Security notes and ideas for extra work](#security-notes-and-ideas-for-extra-work)

---

## The big picture

```mermaid
flowchart LR
    devp([Developer]) -- pull request --> gh[(GitHub)]
    gh -- "PR checks (GitHub Actions)" --> gh
    gh -- "merge to main: webhook" --> jenkins[Jenkins]
    jenkins -- "test, build, scan" --> hub[(Docker Hub)]
    jenkins -- "new tag in overlays/dev" --> gh
    gh -- "promotion PR: overlays/prod" --> gh
    argo[Argo CD] -- watches --> gh
    argo -- deploys --> dev[qbshop-dev]
    argo -- deploys --> prod[qbshop prod]
    sm[(AWS Secrets Manager)] -- External Secrets --> dev & prod
    prod -- nightly backup --> s3[(S3)]
    mon[Prometheus + Grafana + Loki] -. watches .-> dev & prod
    mon -- alerts --> slack([Slack])
```

**How a code change reaches production:**

1. A developer opens a **pull request**. GitHub Actions runs the tests, builds both Docker images and validates the Kubernetes files. Branch protection blocks the merge until these checks pass.
2. The pull request is merged into `main`. GitHub tells Jenkins (webhook). Jenkins runs the tests again, builds two images (the app and the data loader), scans them with Trivy and pushes them to Docker Hub, tagged with the build number.
3. Jenkins writes the new tag into `kubernetes/overlays/dev/image-tags.yaml` and pushes that change. **Jenkins never logs in to the cluster.**
4. Argo CD sees the change and updates the **dev** environment. After every update, a Job loads the product list into MongoDB.
5. You test the change on the dev domain. When it is good, `scripts/promote-to-prod.sh` opens a **promotion pull request** that copies the same tag to `overlays/prod`. After review and merge, Argo CD updates **prod**. The image in prod is exactly the one you tested in dev.
6. All the time: Prometheus collects numbers, Loki collects logs, Grafana shows both, and Alertmanager posts in Slack when something breaks. Every night, MongoDB is backed up to S3.

This way of working, where Git is the only place you change things and a tool keeps the cluster equal to Git, is called **GitOps**.

## Words you will see

| Word | Simple meaning |
|---|---|
| **Image** | A packaged app, ready to run (built from a `Dockerfile`) |
| **Container** | A running image |
| **Pod** | The smallest thing Kubernetes runs: one or more containers |
| **Deployment** | Keeps a number of identical pods running and replaces them on update |
| **StatefulSet** | Like a Deployment, but each pod keeps its own name and disk. Used for databases |
| **Job / CronJob** | A pod that runs a task once and stops / the same on a schedule |
| **Service** | A fixed name and address for a group of pods |
| **Ingress** | Rules that send a web address (domain) to the right Service |
| **Secret / ConfigMap** | Settings for the app. Secret = passwords, ConfigMap = everything else |
| **Namespace** | A folder inside the cluster. Prod lives in `qbshop`, dev in `qbshop-dev` |
| **Environment** | A full copy of the app for one purpose: dev for testing, prod for real users |
| **Kustomize overlay** | The small list of differences for one environment, applied on top of the shared base |
| **Promotion** | Moving a version that was tested in dev to prod |
| **Helm chart** | A ready-made package of Kubernetes files, installed with one command |
| **IRSA** | IAM Roles for Service Accounts: a pod gets AWS permissions without any AWS keys |
| **Terraform state** | Terraform's memory of what it created. We keep it in an S3 bucket |
| **CI / CD** | CI = test and build on every change. CD = deliver it to the servers |
| **GitOps** | Git is the truth; a tool (Argo CD) makes the cluster match Git |
| **Metrics / Logs** | Metrics = numbers over time (CPU, errors). Logs = the text lines the app prints |

## Repository layout

```
.
├── src/                    # The app: pages, components, API routes
├── tests/                  # Unit tests (npm test)
├── .github/workflows/      # Pull request checks (Step 3.8)
├── scripts/
│   ├── migrate-data.ts           # Loads the products into MongoDB
│   ├── Dockerfile.migration      # Image for the data loader
│   ├── create-aws-secrets.sh     # Creates the passwords in AWS Secrets Manager (Step 6)
│   ├── promote-to-prod.sh        # Opens the promotion pull request (Step 9)
│   ├── restore-mongodb.sh        # Restores a backup from S3 (Step 12)
│   └── create-grafana-secret.sh  # Creates the Grafana password (Step 10)
├── Dockerfile              # App image
├── docker-compose.yml      # Run everything on your machine (Step 1)
├── Jenkinsfile             # CI pipeline (Step 3)
├── kubernetes/
│   ├── base/               # The app, the same for every environment
│   ├── overlays/dev/       # What is different in dev (Jenkins updates the tag here)
│   ├── overlays/prod/      # What is different in prod (changed only by pull request)
│   ├── cluster/            # One per cluster: certificate issuer, secret store
│   └── jobs/               # Run by hand: MongoDB restore
├── argocd/                 # Argo CD apps and settings (Step 7)
├── monitoring/             # Prometheus, Grafana, alert rules, Slack (Step 10)
├── logging/                # Loki and Alloy (Step 11)
├── loadtest/               # k6 load test (Step 13)
├── terraform/              # AWS infrastructure (Step 2)
└── CHANGE-ME.md            # Every value you must replace with your own
```

## Before you start

### Accounts you need

- **AWS** account that can create VPC, EC2, EKS, IAM, S3 and Secrets Manager resources
- **GitHub** account
- **Docker Hub** account and an [access token](https://docs.docker.com/security/for-developers/access-tokens/) (use the token, not your password)
- A **domain name** you control. A cheap one is fine. You need it for HTTPS in Step 8.
- A **Slack** workspace where you can add an app (a free workspace is fine). You need it in Step 10.

### Tools on your workstation

Run every command in this README on your workstation (a Linux machine or EC2 instance with these tools).

| Tool | Check that it works |
|---|---|
| Git | `git --version` |
| Docker with Compose | `docker compose version` |
| AWS CLI v2, set up with `aws configure` (region `ap-south-1`) | `aws sts get-caller-identity` |
| Terraform 1.10 or newer | `terraform version` |
| kubectl | `kubectl version --client` |
| Helm 3 | `helm version` |
| OpenSSL | `openssl version` |

> [!WARNING]
> **This project costs money.** EKS, the NAT gateway, the load balancer, the EC2 servers and (a little) Secrets Manager are paid by the hour or month. Finish the project in a few sittings and **always do the [Teardown](#teardown--delete-everything) at the end.**
> Create an [AWS Budget alert](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-create.html) before you start.

## Progress checklist

Tick each step when its ✅ checkpoint is true.

- [ ] Step 0 — My forks have my own Docker Hub user, domains and e-mail
- [ ] Step 1 — The shop runs on my machine
- [ ] Step 2 — Terraform created the VPC, the EKS cluster, the Jenkins server and the backup bucket
- [ ] Step 3 — My first Jenkins build pushed two images, and pull requests show two checks
- [ ] Step 4 — `kubectl get nodes` shows 3 Ready nodes
- [ ] Step 5 — Ingress, cert-manager and metrics-server are running
- [ ] Step 6 — `qbshop/dev` and `qbshop/prod` exist in Secrets Manager and the secret store is Valid
- [ ] Step 7 — Argo CD shows `qbshop-dev` and `qbshop-prod` as Synced and Healthy
- [ ] Step 8 — Both shops open with HTTPS
- [ ] Step 9 — A change went to dev by itself, then to prod through a promotion pull request
- [ ] Step 10 — I saw my pods in Grafana and got an alert in Slack
- [ ] Step 11 — I searched the shop's logs in Grafana
- [ ] Step 12 — A backup is in S3 and I restored it in dev
- [ ] Step 13 — The load test made the HPA add pods
- [ ] Teardown — Everything is deleted

---

## Step 0 — Fork and personalise

**What you will do:** Make your own copy of the code and put your own names in it.

1. Fork **both** repositories to your GitHub account:
   - this repository
   - [jenkins-shared-library](https://github.com/Satyams-git/jenkins-shared-library) (you don't need to change anything in it)
2. Clone **your** fork:
   ```bash
   git clone https://github.com/<your-user>/Qualibytes-Ecommerce.git
   cd Qualibytes-Ecommerce
   ```
3. Open **[CHANGE-ME.md](CHANGE-ME.md)** and replace every value in **section 1** (Docker Hub user, domains, e-mail, repository URL) with yours. Section 1b is done after Step 2. Then:
   ```bash
   git add -A
   git commit -m "Use my own values"
   git push
   ```

✅ **Checkpoint:** The `grep` command at the end of CHANGE-ME.md section 1 prints nothing.

---

## Step 1 — Run the app on your machine (Docker Compose)

**What you will do:** Start the whole shop (database + app) on your workstation with one command.

**Why:** If the app does not work here, it will not work on AWS either. Always test locally first.

### 1.1 Create your settings file

The app reads its settings from a file called `.env`. We give you a template.

```bash
cp .env.example .env
```

Two values in `.env` are empty. Fill them with random values:

```bash
sed -i "s/^MONGO_ROOT_PASSWORD=.*/MONGO_ROOT_PASSWORD=$(openssl rand -hex 16)/" .env
sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" .env
grep -E "MONGO_ROOT_PASSWORD|JWT_SECRET" .env   # both lines must now have a value
```

> 🔒 Never commit `.env` to Git. It holds your passwords. (It is already in `.gitignore`.)

### 1.2 Start everything

```bash
docker compose up -d --build   # first time: 5-10 minutes
docker compose ps              # check the status
```

**You should see:**

| Container | Status | Meaning |
|---|---|---|
| `qbs-mongodb` | `healthy` | The database is ready |
| `qbs-migration` | `exited (0)` | Products were loaded, then it stopped. This is normal. |
| `qbs-app` | `healthy` | The website is running |

Compose starts them in this order: the database first, then the data loader, then the app (see `depends_on` in `docker-compose.yml`).

### 1.3 Open the shop

Open **http://localhost:3000** (on an EC2 workstation: `http://<EC2-public-IP>:3000`). Register a user, add a product to the cart and place an order.

**If it fails:**

| Problem | Fix |
|---|---|
| `Set MONGO_ROOT_PASSWORD in .env` | You skipped 1.1. Fill the value and run `docker compose up -d` again. |
| The page does not open on EC2 | Open port 3000 in the EC2 security group. |
| No products on the home page | Run `docker compose logs migration`. The last line must be `Migration completed successfully`. |

Optional, without Docker: `npm ci`, `npm test`, `npm run dev`.

### 1.4 Stop and clean up

```bash
docker compose down -v   # -v also deletes the database data
```

✅ **Checkpoint:** You saw the shop in your browser and placed one order.

---

## Step 2 — Create the AWS infrastructure (Terraform)

**What you will do:** Create the network, the Kubernetes cluster, the Jenkins server and the backup storage on AWS, with code.

**Why:** With Terraform, the whole setup is written down. You can create it again or delete it with one command.

Terraform creates:

- a **VPC** (your private network) with public and private subnets in two zones
- an **EKS cluster** with 3 worker nodes. The nodes sit in private subnets, so nobody can reach them directly from the internet.
- an **EC2 server for Jenkins**, which installs its tools by itself on first start
- an **S3 bucket for MongoDB backups** (backups older than 14 days are deleted automatically)
- two **IAM roles for pods (IRSA)**: one lets External Secrets Operator *read* the `qbshop/*` secrets, the other lets the backup job write to the backup bucket. No AWS keys are ever stored in the cluster.

The secrets themselves are **not** created by Terraform: everything Terraform creates is written into its state file, and a password does not belong there.

More details: **[terraform/README.md](terraform/README.md)**.

### 2.1 Create an SSH key and a bucket for the Terraform state

```bash
cd terraform

# SSH key for the Jenkins server (creates qualibytes-key and qualibytes-key.pub)
ssh-keygen -t ed25519 -f qualibytes-key -N ""

# S3 bucket for the Terraform state. The name must be unique in the whole world.
BUCKET="tfstate-qbshop-$(whoami)-$RANDOM"
aws s3api create-bucket --bucket "$BUCKET" --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-bucket-versioning --bucket "$BUCKET" \
  --versioning-configuration Status=Enabled
```

### 2.2 Tell Terraform which bucket to use

```bash
cat > backend.hcl <<EOF
bucket = "$BUCKET"
region = "ap-south-1"
EOF
cat backend.hcl   # the bucket line must show your bucket name, not ""
```

`backend.tf` already says *how* to store the state (file path, encryption, locking). `backend.hcl` says *where* (your bucket). Terraform joins the two at `init`.

Optional: to allow only your IP address to open Jenkins, copy `terraform.tfvars.example` to `terraform.tfvars` and set `admin_cidr`.

### 2.3 Create everything

```bash
terraform init -backend-config=backend.hcl   # downloads the providers and connects to the bucket
terraform plan                               # shows what will be created; nothing changes yet
terraform apply                              # type "yes"; takes 15-20 minutes
terraform output                             # shows the values you need next
```

**You should see:** `Apply complete!` and outputs such as `jenkins_url`, `configure_kubectl`, `external_secrets_role_arn`, `mongodb_backup_bucket` and `mongodb_backup_role_arn`.

### 2.4 Put the backup values in Git

The backup job needs to know your bucket and its IAM role. Both contain your AWS account ID, so they are different for everybody:

```bash
terraform output -raw mongodb_backup_bucket; echo
terraform output -raw mongodb_backup_role_arn; echo
cd ..
```

Put the two values in `kubernetes/base/13-mongodb-backup.yaml` (`BACKUP_BUCKET` and the `eks.amazonaws.com/role-arn` annotation; see CHANGE-ME.md section 1b), then commit and push.

**If it fails:**

| Problem | Fix |
|---|---|
| `NoSuchBucket` at `init` | `backend.hcl` has an empty or wrong bucket name. Check `aws s3 ls`. |
| `alias/eks/<cluster-name> already exists` | A cluster with the same name was deleted recently and its KMS key name is still reserved. Create `terraform.tfvars` with `cluster_name = "qualibytes-eks-cluster-2"` and run `terraform apply` again. |
| `Error acquiring the state lock` | Another `terraform` command is still running. Wait for it to finish. |
| `BucketAlreadyExists` for `qbshop-backups-...` | You created the project before in this account and the bucket is left over. Delete it in the S3 console, or import it. |

✅ **Checkpoint:** `terraform output` shows the Jenkins URL, and `13-mongodb-backup.yaml` in your fork has your bucket name and role ARN.

---

## Step 3 — Set up Jenkins (CI) and pull request checks

**What you will do:** Connect Jenkins to GitHub and Docker Hub, run the pipeline once, then protect the `main` branch.

**Why:** After this step, every change is checked before the merge, and built and deployed to dev after the merge.

### 3.1 Wait for Jenkins to install

The Jenkins server installs Java, Jenkins, Docker, Trivy, AWS CLI, Helm and kubectl by itself. This takes about 5 minutes.

```bash
ssh -i terraform/qualibytes-key ubuntu@<jenkins_public_ip>
sudo tail -f /var/log/cloud-init-output.log        # wait for "Installation complete", then Ctrl+C
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```

### 3.2 First login

1. Open `http://<jenkins_public_ip>:8080` and paste the password.
2. Choose **Install suggested plugins** and create your admin user.
3. **Manage Jenkins → Plugins → Available**: install **GitHub Integration** and **Workspace Cleanup** (if not installed yet).

### 3.3 Add your credentials

**Manage Jenkins → Credentials → System → Global credentials → Add Credentials**

| ID (type it exactly) | Kind | Username | Password |
|---|---|---|---|
| `docker-hub-credentials` | Username with password | Docker Hub username | Docker Hub **access token** |
| `github-credentials` | Username with password | GitHub username | GitHub [personal access token](https://github.com/settings/tokens) that can write to your fork (fine-grained token: *Contents: Read and write*) |

The `Jenkinsfile` finds the credentials by these IDs. A different ID means a failed build.

### 3.4 Add the shared library

**Manage Jenkins → System → Global Trusted Pipeline Libraries → Add**

- Name: `Shared`
- Default version: `main`
- Retrieval method: **Modern SCM → Git**
- Project repository: `https://github.com/<your-user>/jenkins-shared-library.git`

The `Jenkinsfile` uses a fixed version of the library: `@Library('Shared@v2.0.0')`. Check that your library fork has the tag `v2.0.0` (GitHub → your fork → **Tags**). If it is missing, create it:

```bash
git clone https://github.com/<your-user>/jenkins-shared-library.git
cd jenkins-shared-library
git tag v2.0.0 && git push origin v2.0.0
```

### 3.5 Create the pipeline job

**New Item → name `qbshop` → Pipeline → OK**

- **Build Triggers:** tick *GitHub hook trigger for GITScm polling*
- **Pipeline:** *Pipeline script from SCM*
  - SCM: **Git**, Repository URL: your fork, Credentials: `github-credentials`
  - Branch: `*/main`
  - Script Path: `Jenkinsfile`

### 3.6 Add the GitHub webhook

In **your fork → Settings → Webhooks → Add webhook**:

- Payload URL: `http://<jenkins_public_ip>:8080/github-webhook/` (keep the `/` at the end)
- Content type: `application/json`
- Events: *Just the push event*

### 3.7 First build

Click **Build Now**. The pipeline:

1. runs the unit tests
2. builds two images: `<you>/qbshop-app:<build-number>` and `<you>/qbshop-migration:<build-number>`
3. scans them with Trivy and pushes them to Docker Hub
4. commits `ci: deploy image tag <n> [ci skip]` to your fork, with the new tag in `kubernetes/overlays/dev/image-tags.yaml`

Jenkins only ever changes the **dev** overlay. Prod is changed by a promotion pull request (Step 9).

That commit triggers Jenkins again. The new build sees that the commit came from Jenkins and stops early with status **NOT_BUILT** (grey). This is on purpose: it stops an endless loop of builds.

> [!NOTE]
> The build ends **UNSTABLE** (yellow) at the Trivy stage. This is expected: the app uses Next.js 14, which no longer gets security updates, so Trivy reports findings. Open the `trivy-*.txt` file in the build's artifacts to see them.

### 3.8 Pull request checks and branch protection

`.github/workflows/pr-checks.yml` runs on every pull request to `main`, on GitHub's own servers:

| Check | What it does |
|---|---|
| **Tests and Docker build** | `npm test`, then builds both images (it does not push them) |
| **Kubernetes manifests** | builds the dev and prod overlays with Kustomize and validates every resource with kubeconform |

GitHub Actions is on by default in a fork only after you allow it: **your fork → Actions → "I understand my workflows, go ahead and enable them"**.

Now make the checks **required**. **Your fork → Settings → Branches → Add branch protection rule** (or **Rules → Rulesets**):

- Branch name pattern: `main`
- ✅ **Require a pull request before merging** (in a team: *Require approvals: 1*)
- ✅ **Require status checks to pass before merging**, then search and add `Tests and Docker build` and `Kubernetes manifests`
- ❌ Leave **Do not allow bypassing the above settings** unticked

Why the last one: Jenkins pushes the dev image tag straight to `main` with your token. As the repository owner, your token may bypass the rule; everybody else must open a pull request.

**Try it:** create a branch, change a word in `src/`, push it and open a pull request. Both checks run; the **Merge** button turns green only when they pass.

✅ **Checkpoint:** Docker Hub shows both images with the build number as the tag, your fork has the `ci: deploy image tag` commit, and a test pull request shows two green checks.

---

## Step 4 — Connect kubectl to the cluster

**What you will do:** Let `kubectl` on your workstation talk to the new EKS cluster.

Use the **same AWS user** that ran `terraform apply`. Terraform made that user an admin of the cluster.

```bash
cd terraform
$(terraform output -raw configure_kubectl)          # runs: aws eks update-kubeconfig ...
cd ..
kubectl get nodes                                   # 3 nodes, STATUS Ready
kubectl get pods -n kube-system | grep ebs-csi      # the disk driver is Running
```

✅ **Checkpoint:** 3 nodes are `Ready`.

---

## Step 5 — Install the cluster add-ons (Helm)

**What you will do:** Install three helpers that the shop needs, with Helm.

| Add-on | Job |
|---|---|
| **NGINX Ingress Controller** | Creates one AWS load balancer and sends each domain to the right app |
| **cert-manager** | Gets free HTTPS certificates from Let's Encrypt and renews them |
| **metrics-server** | Measures CPU and memory of pods; the autoscaler (HPA) needs it |

```bash
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add jetstack https://charts.jetstack.io
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm repo update

helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace

helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set crds.enabled=true

helm install metrics-server metrics-server/metrics-server --namespace kube-system
```

Then tell cert-manager to use Let's Encrypt. This is one object for the whole cluster, shared by dev and prod:

```bash
kubectl wait --for=condition=available deployment --all -n cert-manager --timeout=180s
kubectl apply -f kubernetes/cluster/cluster-issuer.yaml
```

Check:

```bash
kubectl get pods -n ingress-nginx     # controller Running
kubectl get pods -n cert-manager      # 3 pods Running
kubectl get clusterissuer             # letsencrypt-prod  READY True
kubectl top nodes                     # shows CPU and memory (wait about 1 minute)
```

✅ **Checkpoint:** All pods are `Running`, the ClusterIssuer is `READY True` and `kubectl top nodes` shows numbers.

---

## Step 6 — Secrets in AWS Secrets Manager

**What you will do:** Store the passwords in AWS Secrets Manager and install **External Secrets Operator**, which copies them into the cluster.

**Why:** Passwords never go into Git. In Kubernetes, a Secret is only base64 *encoded*, not encrypted, so a Secret YAML in Git would leak the password to anyone who can read the repository. With this setup:

- the real values live in **AWS Secrets Manager** (encrypted, every read is logged in CloudTrail)
- Git only contains the **name** of the secret (`kubernetes/base/05-external-secret.yaml`)
- the operator creates the normal Kubernetes Secret `qbshop-secrets` in each namespace, and keeps it up to date
- dev and prod have **different** passwords: `qbshop/dev` and `qbshop/prod`

### 6.1 Create the secrets in AWS

```bash
./scripts/create-aws-secrets.sh dev
./scripts/create-aws-secrets.sh prod
aws secretsmanager list-secrets --query "SecretList[].Name"   # qbshop/dev, qbshop/prod
```

Each secret holds 4 values: MongoDB user, MongoDB password, MongoDB connection string and JWT secret. The script makes random ones. If a secret already exists, it does nothing, so running it twice is safe.

These are new values for the cluster. The `.env` file from Step 1 was only for Docker Compose on your machine; the cluster cannot read it, and it has its own new databases.

### 6.2 Install External Secrets Operator

The operator's ServiceAccount gets the IAM role that Terraform created (IRSA), so it can read `qbshop/*` and nothing else:

```bash
helm repo add external-secrets https://charts.external-secrets.io
helm repo update

helm install external-secrets external-secrets/external-secrets \
  --namespace external-secrets --create-namespace \
  --version 2.15.0 \
  --set serviceAccount.annotations."eks\.amazonaws\.com/role-arn"="$(terraform -chdir=terraform output -raw external_secrets_role_arn)"

kubectl wait --for=condition=available deployment --all -n external-secrets --timeout=180s
```

### 6.3 Tell the operator where the secrets are

```bash
kubectl apply -f kubernetes/cluster/cluster-secret-store.yaml
kubectl get clustersecretstore        # aws-secrets-manager  STATUS Valid  READY True
```

✅ **Checkpoint:** The secret store shows `Valid` / `READY True`. (The `qbshop-secrets` Secrets appear in Step 7, when Argo CD creates the namespaces.)

---

## Step 7 — Deploy dev and prod (Argo CD)

**What you will do:** Install Argo CD and give it two applications, one per environment.

**Why:** From now on you never run `kubectl apply` for the app. You change Git, and Argo CD changes the cluster.

| Argo CD application | Git folder | Namespace | Changed by |
|---|---|---|---|
| `qbshop-dev` | `kubernetes/overlays/dev` | `qbshop-dev` | Jenkins, after every merge to `main` |
| `qbshop-prod` | `kubernetes/overlays/prod` | `qbshop` | a promotion pull request (Step 9) |

Both overlays use the same files from `kubernetes/base/`. Each overlay only lists what is different: namespace, domain, image tags, number of pods and which AWS secret to read. To see exactly what Argo CD will apply:

```bash
kubectl kustomize kubernetes/overlays/dev | less
```

### 7.1 Install Argo CD

```bash
kubectl create namespace argocd
kubectl apply -n argocd --server-side \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl wait --for=condition=available deployment --all -n argocd --timeout=300s
```

Get the admin password (user name: `admin`):

```bash
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath="{.data.password}" | base64 -d; echo
```

### 7.2 Make the Argo CD UI available on your domain

```bash
kubectl apply -f argocd/argocd-cmd-params-cm.yaml      # HTTPS is handled by the Ingress
kubectl -n argocd rollout restart deployment argocd-server
kubectl apply -f argocd/argocd-ingress.yaml
```

The UI will open at `https://argocd.<your-domain>` after Step 8.

### 7.3 Give prod its first version

Your first Jenkins build put its tag in the dev overlay only. Prod still has the tag from the original repository, which does not exist in your Docker Hub. Promote your tag to prod once now (Step 9 explains this script in detail):

```bash
./scripts/promote-to-prod.sh
```

Open the link it prints, create the pull request, wait for the two checks, and merge it.

### 7.4 Deploy both environments

```bash
kubectl apply -f argocd/application.yaml
kubectl get applications -n argocd         # qbshop-dev and qbshop-prod: Synced, Healthy (2-4 minutes)
kubectl get externalsecret -A              # both: SecretSynced, READY True
kubectl get pods -n qbshop                 # prod
kubectl get pods -n qbshop-dev             # dev
```

**You should see (prod):**

| Pod | Status | What it is |
|---|---|---|
| `mongodb-0` | `1/1 Running` | The database, with its own disk (EBS volume) |
| `qbshop-...` (2 pods) | `1/1 Running` | The shop |
| `db-migration-...` | `Completed` | Loaded the products, then stopped |

Dev looks the same with **1** shop pod.

> After your first login to Argo CD, change the admin password in **User Info → Update Password**.

✅ **Checkpoint:** `qbshop-dev` and `qbshop-prod` are `Synced` and `Healthy`.

---

## Step 8 — Domains and HTTPS

**What you will do:** Point your domains to the load balancer and get HTTPS certificates.

### 8.1 Find the load balancer address

```bash
kubectl get svc ingress-nginx-controller -n ingress-nginx \
  -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'; echo
```

### 8.2 Add DNS records

At your domain provider, create these **CNAME** records. Each one points to the load balancer address from 8.1.

| Name | For |
|---|---|
| `qbshop` (the host in `kubernetes/base/10-ingress.yaml`) | the shop, prod |
| `qbshop-dev` (the host in `kubernetes/overlays/dev/kustomization.yaml`) | the shop, dev |
| `argocd` (the host in `argocd/argocd-ingress.yaml`) | the Argo CD UI |
| `grafana` | Grafana, used in Step 10 |

> A root domain (`example.com` with nothing in front) usually cannot be a CNAME. Use subdomains like the ones above.

### 8.3 Wait for the certificates

When DNS works, cert-manager gets the certificates by itself.

```bash
nslookup qbshop.<your-domain>            # must return the load balancer
kubectl get certificate -A               # READY True after 1-5 minutes
```

Open `https://qbshop.<your-domain>` (prod), `https://qbshop-dev.<your-domain>` (dev) and `https://argocd.<your-domain>` (Argo CD).

**If it fails:** a certificate that stays `READY False` almost always means DNS is not ready yet. Check with `nslookup`, wait a few minutes, then run `kubectl describe challenge -A`.

✅ **Checkpoint:** Both shops open with a padlock 🔒 in the browser.

---

## Step 9 — The full release flow: dev, then prod

First check that everything answers:

```bash
curl -s https://qbshop.<your-domain>/api/health          # {"status":"ok"}     the app is alive
curl -s https://qbshop.<your-domain>/api/health/ready    # {"status":"ready"}  the app can reach MongoDB
curl -sI http://qbshop.<your-domain> | head -1           # 308 Permanent Redirect   HTTP goes to HTTPS
kubectl get hpa -A                                       # TARGETS shows a %, not <unknown>
```

**Now release a change the way a company does:**

1. **Branch and pull request.** Create a branch, change some text in `src/`, push it and open a pull request. The two checks run.
2. **Merge.** When the checks are green, merge. Jenkins builds, pushes the images and commits the new tag to `overlays/dev`.
3. **Dev.** Within about 3 minutes Argo CD updates `qbshop-dev`. Open `https://qbshop-dev.<your-domain>` and check your change. Prod has not changed.
4. **Promote.** When dev is good:
   ```bash
   ./scripts/promote-to-prod.sh          # or: ./scripts/promote-to-prod.sh <build-number>
   ```
   The script copies the dev tag into `overlays/prod/image-tags.yaml`, commits on a branch `release/prod-<tag>` and prints the link for the pull request. The commit message contains `[ci skip]`, so Jenkins does not build again: prod gets **exactly the image you tested in dev**.
5. **Prod.** Open the pull request, wait for the checks, merge. Argo CD updates `qbshop-prod`. Refresh `https://qbshop.<your-domain>`.

You did not run a single `kubectl` command for the release, and Git shows who released what and when.

**Rollback:** in GitHub, open the merged promotion pull request and click **Revert**, then merge the revert pull request. Or run `./scripts/promote-to-prod.sh <previous-build-number>`.

✅ **Checkpoint:** Your change reached dev by itself and prod through a promotion pull request.

---

## Step 10 — Monitoring and Slack alerts

**What you will do:** Add graphs and alerts to your cluster, and send the alerts to Slack.

**Why:** `kubectl` shows you what is happening *right now*. Monitoring keeps a history, shows it as graphs and tells you when something breaks, even when you are not looking.

**The tools, in one line each:**

| Tool | Job |
|---|---|
| **Prometheus** | Collects numbers (CPU, memory, requests, errors) every 30 seconds and stores them |
| **Grafana** | Shows those numbers as dashboards in your browser |
| **Alertmanager** | Receives the alerts from Prometheus, groups them and posts them in Slack |

All three are installed together by one Helm chart, `kube-prometheus-stack`. Argo CD installs it for you from Git, the same way it deploys the shop.

### 10.1 Create a Slack webhook

1. In Slack, create a channel `#qbshop-alerts`.
2. Go to **https://api.slack.com/apps → Create New App → From scratch**, give it a name (`Alertmanager`) and pick your workspace.
3. **Incoming Webhooks** → turn it **On** → **Add New Webhook to Workspace** → choose `#qbshop-alerts` → **Allow**.
4. Copy the webhook URL (`https://hooks.slack.com/services/...`). Treat it like a password: anyone who has it can post in your channel.
5. Store it in Secrets Manager:
   ```bash
   ./scripts/create-aws-secrets.sh monitoring     # paste the URL when asked
   ```

If you used a different channel name, change `channel:` in `monitoring/k8s/slack-alerts.yaml`.

### 10.2 Install

```bash
./scripts/create-grafana-secret.sh            # creates the Grafana password; copy it now
kubectl apply -f monitoring/monitoring-app.yaml
kubectl get applications -n argocd            # wait until monitoring is Synced + Healthy (3-5 min)
kubectl get pods -n monitoring                # all pods Running
kubectl get externalsecret -n monitoring      # alertmanager-slack: SecretSynced
```

Turn on traffic numbers from the NGINX Ingress (visitors, errors, speed):

```bash
helm upgrade ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --reuse-values \
  -f monitoring/ingress-nginx-metrics.yaml
```

### 10.3 Open Grafana

1. Make sure the `grafana` CNAME record from Step 8 exists.
2. Wait until the certificate is ready:
   ```bash
   kubectl get certificate -n monitoring   # grafana-tls: READY True
   ```
3. Open **https://grafana.\<your-domain\>**.
4. Log in as **admin** with the password from 10.2. Lost it?
   ```bash
   kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
   ```

### 10.4 Look around

| Open this in Grafana | What it shows |
|---|---|
| Dashboards → **Kubernetes / Compute Resources / Namespace (Pods)**, namespace `qbshop` or `qbshop-dev` | CPU and memory of each shop pod |
| Dashboards → **NGINX Ingress controller** | Visitors per second, errors, page speed |
| Dashboards → **Node Exporter / Nodes** | CPU, memory and disk of each server |
| **Alerting → Alert rules** | Our 7 alerts and their state |

Our 7 alerts (in `monitoring/k8s/alert-rules.yaml`). They watch **both** environments, and every alert says which namespace it is about:

| Alert | Fires when |
|---|---|
| QbshopAppDown | No shop pod is running for 2 minutes |
| MongoDBDown | The database is not ready for 2 minutes |
| QbshopPodRestarting | A pod restarts more than 3 times in 15 minutes |
| QbshopHighErrorRate | More than 5% of requests fail with a 5xx error |
| QbshopSlowResponses | Pages take more than 1 second (for 95% of visitors) |
| MongoDBBackupMissing | No successful backup for more than 26 hours (Step 12) |
| NodeDiskAlmostFull | A server disk is more than 85% full |

Every rule has the label `team: qbshop`. `monitoring/k8s/slack-alerts.yaml` sends exactly these alerts to Slack, so the many general alerts of the chart do not flood your channel.

### 10.5 Test an alert (in dev)

Take the dev shop down:

```bash
kubectl scale deployment qbshop -n qbshop-dev --replicas=0
```

Argo CD does **not** undo this, and that is on purpose: the number of pods is not in Git (the HPA owns it), so there is nothing to compare. The HPA does not scale up from 0 either.

Wait 2 minutes. In Grafana **Alerting → Alert rules**, `QbshopAppDown` changes from **Pending** to **Firing** 🔴. About 30 seconds later, Slack shows `[FIRING] QbshopAppDown` with the namespace `qbshop-dev`.

Bring it back:

```bash
kubectl scale deployment qbshop -n qbshop-dev --replicas=1
```

A few minutes later Slack shows `[RESOLVED] QbshopAppDown`.

> Prometheus and Alertmanager have no web address of their own on purpose: they have no login. Only Grafana, which has a login, is open on the internet.

**If it fails:**

| Problem | Fix |
|---|---|
| `monitoring` stays OutOfSync | Wait 5 minutes (Argo CD tries again). Then run `kubectl describe application monitoring -n argocd`. |
| Grafana pod does not start | You skipped `create-grafana-secret.sh`. Run it, then delete the Grafana pod. |
| `alertmanager-slack` shows `SecretSyncedError` | The AWS secret `qbshop/monitoring` is missing. Step 10.1. |
| Alert fires in Grafana but nothing in Slack | `kubectl logs -n monitoring alertmanager-monitoring-kube-prometheus-alertmanager-0`. A `404` or `invalid_token` means the webhook URL is wrong: update it with `aws secretsmanager put-secret-value`. |
| `helm upgrade` says *no matches for kind ServiceMonitor* | The monitoring stack is not installed yet. Finish 10.2 first. |
| NGINX dashboard is empty | You skipped the `helm upgrade` in 10.2, or nobody has opened the shop yet. |

✅ **Checkpoint:** You saw your pods on a dashboard and got a FIRING and a RESOLVED message in Slack.

---

## Step 11 — Logs (Loki)

**What you will do:** Collect the logs of every pod in one place and search them in Grafana.

**Why:** `kubectl logs` shows one pod at a time, and the logs are gone when the pod is deleted. With Loki you search all pods at once, including pods that no longer exist.

| Tool | Job |
|---|---|
| **Grafana Alloy** | Reads the logs of every pod through the Kubernetes API and sends them to Loki |
| **Grafana Loki** | Stores the logs for 7 days (10 GiB EBS volume) |

```bash
kubectl apply -f logging/loki-app.yaml
kubectl apply -f logging/alloy-app.yaml
kubectl get applications -n argocd     # loki and alloy: Synced, Healthy (2-3 minutes)
kubectl get pods -n logging            # loki-0 and alloy-... Running
```

Grafana already knows Loki (`additionalDataSources` in `monitoring/monitoring-app.yaml`). In Grafana open **Explore**, choose the data source **Loki** and try:

| Query | Shows |
|---|---|
| `{namespace="qbshop", app="qbshop"}` | All prod shop logs |
| `{namespace="qbshop-dev"} \|= "error"` | Lines that contain "error" in dev |
| `{app="mongodb-backup"}` | Output of the backup jobs (Step 12) |
| `sum by (namespace) (count_over_time({app="qbshop"} \|= "error" [5m]))` | Number of error lines per environment, as a graph |

✅ **Checkpoint:** You see the shop's log lines in Grafana Explore.

---

## Step 12 — Backups and restore

**What you will do:** Check the nightly MongoDB backup and practise a restore.

**Why:** A backup you have never restored is only a hope. Companies test restores regularly.

`kubernetes/base/13-mongodb-backup.yaml` runs every night at 02:00 (India time) in both environments:

1. `mongodump` writes the `easyshop` database to a compressed file
2. the AWS CLI uploads it to `s3://<backup-bucket>/<namespace>/qbshop-<date>-<time>.archive.gz`

The pod gets its S3 permission from the IAM role (IRSA). It can write to and read from this one bucket only. S3 deletes backups older than 14 days.

### 12.1 Run a backup now

```bash
kubectl -n qbshop-dev create job --from=cronjob/mongodb-backup backup-now
kubectl -n qbshop-dev wait --for=condition=complete job/backup-now --timeout=300s
kubectl -n qbshop-dev logs job/backup-now -c upload         # "Backup uploaded: s3://..."
aws s3 ls "s3://$(terraform -chdir=terraform output -raw mongodb_backup_bucket)/qbshop-dev/"
```

### 12.2 Practise a restore in dev

1. Open the dev shop, register a new user, and remember the e-mail.
2. Make a fresh backup (12.1, with the job name `backup-2`).
3. "Lose" the data: delete the products from the database:
   ```bash
   kubectl -n qbshop-dev exec mongodb-0 -- sh -c \
     'mongosh -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --quiet easyshop --authenticationDatabase admin --eval "db.products.deleteMany({})"'
   ```
   The dev shop now shows no products.
4. Restore the latest backup:
   ```bash
   ./scripts/restore-mongodb.sh dev       # type "yes" when asked
   ```
5. Refresh the dev shop: the products are back, and you can log in with the user from point 1.

> Never practise on prod. `restore-mongodb.sh prod` exists for a real emergency, and it replaces the current prod data.

✅ **Checkpoint:** A backup file is in S3, and the restore brought the dev data back.

---

## Step 13 — Load test

**What you will do:** Send traffic to the dev shop with [k6](https://k6.io) and watch the autoscaler (HPA) add pods.

**Why:** You want to know how many users the shop can serve, and to see that autoscaling really works, before real users find out for you.

`loadtest/k6-script.js` simulates 30 shoppers for 6 minutes. It runs inside the cluster against the dev Service, so it never touches prod and does not depend on DNS.

Open a second terminal and watch the HPA:

```bash
kubectl -n qbshop-dev get hpa qbshop-hpa -w
```

In the first terminal, start the test:

```bash
kubectl -n qbshop-dev create configmap k6-script \
  --from-file=loadtest/k6-script.js --dry-run=client -o yaml | kubectl apply -f -
kubectl -n qbshop-dev delete job k6-load-test --ignore-not-found
kubectl -n qbshop-dev apply -f loadtest/k6-job.yaml
kubectl -n qbshop-dev logs -f job/k6-load-test
```

**You should see:** CPU in the HPA goes above 70%, and `REPLICAS` grows from 1 to 2 or 3. When the test ends, it goes back down to 1 after about 5 minutes.

At the end, k6 prints a summary. Write down **your** numbers:

| Number | Where in the k6 summary | Your value |
|---|---|---|
| Requests per second | `http_reqs` (the `/s` value) | |
| 95% of requests faster than | `http_req_duration ... p(95)` | |
| Error rate | `http_req_failed` | |
| Highest number of pods | the `-w` window | |

Also look at Grafana during the test: the NGINX dashboard (dev requests) and **Kubernetes / Compute Resources / Namespace (Pods)** for `qbshop-dev`.

✅ **Checkpoint:** The HPA added at least one pod, and you have your four numbers.

---

## Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| `docker compose up` says *Set MONGO_ROOT_PASSWORD in .env* | `.env` is missing or empty | Step 1.1 |
| Login on `http://<ip>:3000` works, then you are logged out | The browser drops `Secure` cookies on plain HTTP | Keep `COOKIE_SECURE=false` in `.env`. Kubernetes uses HTTPS and `true`. |
| Jenkins page does not open | Jenkins is still installing, or your IP is not in `admin_cidr` | Check `/var/log/cloud-init-output.log`. If you changed `admin_cidr`, fix it and `terraform apply` |
| `permission denied ... docker.sock` in Jenkins | Jenkins was not restarted after joining the `docker` group | `sudo systemctl restart jenkins` |
| Webhook has a red ✗ in GitHub | Wrong URL, or Jenkins not reachable | The URL must end with `/github-webhook/` |
| Build fails at *Update Kubernetes Manifests* with 403 | The GitHub token cannot write to your fork | Give the token *Contents: Read and write* |
| Build fails at *Update Kubernetes Manifests*: *protected branch* | Branch protection blocks Jenkins | Untick *Do not allow bypassing the above settings* (Step 3.8) |
| Pull request shows no checks | GitHub Actions is not enabled in your fork | Your fork → **Actions** → enable workflows |
| `clustersecretstore` is not `Valid` | The operator has no AWS permission | Check the role ARN: `kubectl -n external-secrets get sa external-secrets -o yaml`. Re-run the `helm install` of Step 6.2 with `helm upgrade` |
| ExternalSecret shows `SecretSyncedError` | The AWS secret does not exist, or has another name | `aws secretsmanager list-secrets`. Step 6.1 |
| Pods show `CreateContainerConfigError` | The Secret `qbshop-secrets` is missing | `kubectl get externalsecret -A`, then the two rows above |
| `mongodb-0` stays `Pending` | The disk was not created | `kubectl describe pvc -n qbshop`. In the EKS console, check that the `aws-ebs-csi-driver` add-on is *Active* |
| App pods are `0/1 Running` | The app cannot reach MongoDB | `kubectl logs -n qbshop deploy/qbshop` and `kubectl logs -n qbshop mongodb-0` |
| `ImagePullBackOff` in prod | Prod still has a tag that is not in your Docker Hub | Step 7.3 |
| `ImagePullBackOff` in dev | The image name or tag is not on Docker Hub | Check your Docker Hub user in `kubernetes/` and that the pipeline pushed |
| Pods stay `Pending`, *Insufficient cpu* | The nodes are full | `kubectl get nodes`: you need 3. See the note in `terraform/eks.tf` |
| Certificate stays `READY False` | DNS does not point to the load balancer yet | Step 8.3 |
| HPA shows `<unknown>` | metrics-server is missing | Step 5 |
| Backup job: `AccessDenied` | Wrong role ARN or bucket in `13-mongodb-backup.yaml` | Step 2.4 |
| Monitoring problems | | See "If it fails" in Step 10 |

## Teardown — delete everything

**Do this every time you finish.** Delete things **in this order**. The load balancer and the EBS volumes were created by Kubernetes, not by Terraform; if they still exist, Terraform cannot delete the VPC.

```bash
# 1. Delete the shop (Argo CD stops re-creating it)
kubectl delete -f argocd/application.yaml
kubectl delete namespace qbshop qbshop-dev    # also deletes the MongoDB disks

# 2. Delete logs and monitoring
kubectl delete -f logging/alloy-app.yaml -f logging/loki-app.yaml
kubectl delete -f monitoring/monitoring-app.yaml
kubectl delete namespace logging monitoring   # also deletes the Loki and Prometheus disks

# 3. Delete the load balancer (wait until the command finishes)
helm uninstall ingress-nginx -n ingress-nginx

# 4. Delete the secrets in AWS Secrets Manager. Without
#    --force-delete-without-recovery AWS keeps them for 7-30 days, and
#    the same names cannot be created again during that time.
for s in qbshop/dev qbshop/prod qbshop/monitoring; do
  aws secretsmanager delete-secret --secret-id "$s" --force-delete-without-recovery
done

# 5. Delete the AWS infrastructure, including the backup bucket (about 15 minutes)
cd terraform
terraform destroy                             # type "yes"
```

When you are completely done with the project, also delete the S3 state bucket. Then check the AWS console for anything left: **EC2 → Load Balancers** and **EC2 → Volumes** should be empty.

## Upgrading from the single-environment version

Use this only if your cluster still runs the earlier version of this project (one Argo CD app called `qbshop` that watched `kubernetes/`). It keeps your prod data.

1. **Update your fork:** GitHub → your fork → **Sync fork**. Then redo CHANGE-ME.md for the new files (overlays, backup values, Slack channel).
2. **Terraform:** `terraform apply` creates the new IAM roles and the backup bucket. Then Step 2.4. For the third node, see the note in `terraform/eks.tf`.
3. **Secrets:** Step 6.2 and 6.3, then:
   ```bash
   ./scripts/create-aws-secrets.sh prod   # copies your CURRENT prod passwords from the cluster
   ./scripts/create-aws-secrets.sh dev    # new passwords for dev
   ```
   Copying matters: MongoDB set its admin password when its disk was first created, so prod must keep the same one.
4. **Switch Argo CD to the new apps** (your pods keep running during this):
   ```bash
   kubectl -n argocd delete application qbshop          # removes only the app, not the pods
   kubectl -n qbshop delete secret qbshop-secrets       # External Secrets re-creates it from AWS
   kubectl apply -f kubernetes/cluster/cluster-issuer.yaml
   kubectl apply -f argocd/application.yaml
   ```
5. Continue with Steps 3.8, 7.3, 8 (the `qbshop-dev` record), 10.1 and 11-13.

## Security notes and ideas for extra work

**What this project already does right**

- No passwords in Git: `.env` is ignored, and Kubernetes Secrets come from AWS Secrets Manager.
- Dev and prod have separate passwords and separate databases.
- No AWS keys in the cluster: pods get narrow permissions through IRSA.
- Nothing reaches `main` without passing tests, and prod changes only through a reviewed pull request.
- The login token is in an `httpOnly`, `Secure` cookie that JavaScript cannot read.
- Prices and totals are always calculated on the server.
- Admin pages and APIs check the user's role.
- Containers run as a normal user, not as root.
- MongoDB needs a password, cannot be reached from outside the cluster, and is backed up every night.
- Worker nodes are in private subnets.
- Every image is scanned by Trivy before it is pushed.

**Known limits: good tasks if you want to go further**

| Limit | Why it matters | What you could do |
|---|---|---|
| Next.js 14 no longer gets security updates | Trivy keeps reporting findings | Upgrade to a supported Next.js, then set `failOnVulnerabilities: true` in the `Jenkinsfile` |
| The community NGINX Ingress controller was retired in March 2026 | It is the front door of the cluster | Move to the Gateway API or another maintained Ingress controller |
| Dev and prod share one cluster | A problem in dev (full nodes, a bad add-on) can affect prod | A separate cluster, or even a separate AWS account, for prod |
| MongoDB is one pod and the app uses the admin user | No high availability, too many permissions | A MongoDB replica set or a managed database, and an app user with access to one database only |
| Spot nodes and one NAT gateway | Cheaper, but less reliable | On-demand nodes for prod and one NAT gateway per zone |
| No cluster autoscaler | Nodes do not grow when the HPA adds pods | Install Karpenter or the Cluster Autoscaler |
| Jenkins is open to the whole internet (`admin_cidr = 0.0.0.0/0`) | Anyone can try to log in | Set `admin_cidr` to your IP (`/32`), or use a VPN |
| Backups stay in the same AWS account and region | One mistake or account problem can lose data and backups together | S3 replication to another region, and Object Lock |
| The app has no metrics of its own | Only traffic seen by NGINX is measured | Add `prom-client` to the app and a ServiceMonitor for `/api/metrics` |
