# 🛍️ QualiBytesShop — End-to-End DevOps Project

QualiBytesShop is an online shop (Next.js, TypeScript, MongoDB). In this project you take it **from source code to a live HTTPS website on AWS**, step by step, using the DevOps tools from the course.

When you finish, you will have:

- the shop running on a Kubernetes cluster (AWS EKS) at `https://<your-domain>`
- a Jenkins pipeline that tests, builds, scans and publishes the app on every `git push`
- Argo CD that deploys every new version for you
- Grafana dashboards and alerts that show you the health of the shop

| Topic | Tool | Where in this repository |
|---|---|---|
| Containers | Docker (multi-stage build) | `Dockerfile`, `scripts/Dockerfile.migration` |
| Local environment | Docker Compose | `docker-compose.yml` |
| Infrastructure as Code | Terraform | `terraform/` |
| Cloud | AWS (VPC, EKS, EC2, IAM, S3) | `terraform/` |
| Continuous Integration (CI) | Jenkins + shared library | `Jenkinsfile`, [jenkins-shared-library](https://github.com/Satyams-git/jenkins-shared-library) |
| Testing | Jest unit tests | `tests/` |
| Security scanning | Trivy | `Jenkinsfile` (Security Scan stage) |
| Kubernetes | StatefulSet, Deployment, Job, Service, HPA, probes | `kubernetes/` |
| HTTPS | NGINX Ingress, cert-manager, Let's Encrypt | `kubernetes/10-ingress.yaml`, `kubernetes/00-cluster-issuer.yml` |
| Continuous Delivery (CD) / GitOps | Argo CD | `argocd/` |
| Package manager for Kubernetes | Helm | Step 5 |
| Monitoring and alerts | Prometheus, Grafana, Alertmanager | `monitoring/` |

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
9. [Step 3 — Set up Jenkins (CI)](#step-3--set-up-jenkins-ci)
10. [Step 4 — Connect kubectl to the cluster](#step-4--connect-kubectl-to-the-cluster)
11. [Step 5 — Install the cluster add-ons (Helm)](#step-5--install-the-cluster-add-ons-helm)
12. [Step 6 — Create the app secrets](#step-6--create-the-app-secrets)
13. [Step 7 — Deploy the shop (Argo CD)](#step-7--deploy-the-shop-argo-cd)
14. [Step 8 — Domain and HTTPS](#step-8--domain-and-https)
15. [Step 9 — Check everything](#step-9--check-everything)
16. [Step 10 — Monitoring (Prometheus + Grafana)](#step-10--monitoring-prometheus--grafana)
17. [Troubleshooting](#troubleshooting)
18. [Teardown — delete everything](#teardown--delete-everything)
19. [Security notes and ideas for extra work](#security-notes-and-ideas-for-extra-work)

---

## The big picture

```mermaid
flowchart LR
    dev([You]) -- git push --> gh[(GitHub)]
    gh -- webhook --> jenkins[Jenkins]
    jenkins -- "test, build, scan" --> hub[(Docker Hub)]
    jenkins -- "new image tag" --> gh
    argo[Argo CD] -- watches --> gh
    argo -- deploys --> k8s[EKS cluster<br/>shop + MongoDB]
    hub -- image --> k8s
    user([Visitor]) -- HTTPS --> lb[Load balancer] --> k8s
    graf[Prometheus + Grafana] -. watches .-> k8s
```

**How a code change reaches the live website:**

1. You push code to GitHub.
2. GitHub tells Jenkins (webhook). Jenkins runs the tests, builds two Docker images (the app and the data loader), scans them with Trivy and pushes them to Docker Hub.
3. Jenkins writes the new image tag (the build number) into the files in `kubernetes/` and pushes that change to GitHub. **Jenkins never logs in to the cluster.**
4. Argo CD sees the change in GitHub and updates the cluster. Kubernetes replaces the old pods with new ones.
5. After every update, Argo CD runs a small Job that loads the product list into MongoDB.
6. Prometheus collects numbers from the cluster all the time. Grafana shows them as graphs and alerts you when something breaks.

This way of working, where Git is the only place you change things and a tool keeps the cluster equal to Git, is called **GitOps**.

## Words you will see

| Word | Simple meaning |
|---|---|
| **Image** | A packaged app, ready to run (built from a `Dockerfile`) |
| **Container** | A running image |
| **Pod** | The smallest thing Kubernetes runs: one or more containers |
| **Deployment** | Keeps a number of identical pods running and replaces them on update |
| **StatefulSet** | Like a Deployment, but each pod keeps its own name and disk. Used for databases |
| **Service** | A fixed name and address for a group of pods |
| **Ingress** | Rules that send a web address (domain) to the right Service |
| **Secret / ConfigMap** | Settings for the app. Secret = passwords, ConfigMap = everything else |
| **Namespace** | A folder inside the cluster. Our shop lives in `qbshop` |
| **Helm chart** | A ready-made package of Kubernetes files, installed with one command |
| **Terraform state** | Terraform's memory of what it created. We keep it in an S3 bucket |
| **CI / CD** | CI = test and build on every change. CD = deliver it to the servers |
| **GitOps** | Git is the truth; a tool (Argo CD) makes the cluster match Git |
| **Metrics** | Numbers measured over time: CPU, memory, requests, errors |

## Repository layout

```
.
├── src/                    # The app: pages, components, API routes
│   ├── app/api/            #   API: auth, products, cart, orders, health checks
│   └── lib/                #   Database connection, login helpers, validation
├── tests/                  # Unit tests (npm test)
├── scripts/
│   ├── migrate-data.ts           # Loads the products into MongoDB
│   ├── Dockerfile.migration      # Image for the data loader
│   ├── create-k8s-secrets.sh     # Creates the app passwords in the cluster (Step 6)
│   └── create-grafana-secret.sh  # Creates the Grafana password (Step 10)
├── .db/db.json             # The product list
├── Dockerfile              # App image
├── docker-compose.yml      # Run everything on your machine (Step 1)
├── .env.example            # Template for your local settings
├── Jenkinsfile             # CI pipeline (Step 3)
├── kubernetes/             # Files that Argo CD deploys (Step 7)
├── argocd/                 # Argo CD settings (Step 7)
├── monitoring/             # Prometheus, Grafana, alert rules (Step 10)
├── terraform/              # AWS infrastructure (Step 2)
└── CHANGE-ME.md            # Every value you must replace with your own
```

## Before you start

### Accounts you need

- **AWS** account that can create VPC, EC2, EKS and IAM resources
- **GitHub** account
- **Docker Hub** account and an [access token](https://docs.docker.com/security/for-developers/access-tokens/) (use the token, not your password)
- A **domain name** you control. A cheap one is fine. You need it for HTTPS in Step 8.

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
> **This project costs money.** EKS, the NAT gateway, the load balancer and the EC2 servers are paid by the hour. Finish the project in one or two sittings and **always do the [Teardown](#teardown--delete-everything) at the end.**
> Create an [AWS Budget alert](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-create.html) before you start.

## Progress checklist

Tick each step when its ✅ checkpoint is true.

- [ ] Step 0 — My forks have my own Docker Hub user, domain and e-mail
- [ ] Step 1 — The shop runs on my machine
- [ ] Step 2 — Terraform created the VPC, the EKS cluster and the Jenkins server
- [ ] Step 3 — My first Jenkins build pushed two images to Docker Hub
- [ ] Step 4 — `kubectl get nodes` shows 2 Ready nodes
- [ ] Step 5 — Ingress, cert-manager and metrics-server are running
- [ ] Step 6 — The `qbshop-secrets` Secret exists
- [ ] Step 7 — Argo CD shows the app as Synced and Healthy
- [ ] Step 8 — The shop opens at `https://<my-domain>`
- [ ] Step 9 — A `git push` went all the way to the live site by itself
- [ ] Step 10 — I saw my pods in Grafana and tested an alert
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
3. Open **[CHANGE-ME.md](CHANGE-ME.md)** and replace every value it lists (Docker Hub user, domain, e-mail, repository URL) with yours. Then:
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

**What you will do:** Create the network, the Kubernetes cluster and the Jenkins server on AWS, with code.

**Why:** With Terraform, the whole setup is written down. You can create it again or delete it with one command.

Terraform creates:

- a **VPC** (your private network) with public and private subnets in two zones
- an **EKS cluster** with 2 worker nodes. The nodes sit in private subnets, so nobody can reach them directly from the internet.
- an **EC2 server for Jenkins**, which installs its tools by itself on first start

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

**You should see:** `Apply complete!` and outputs such as `jenkins_url`, `ssh_to_jenkins` and `configure_kubectl`. You need these values in Steps 3 and 4.

**If it fails:**

| Problem | Fix |
|---|---|
| `NoSuchBucket` at `init` | `backend.hcl` has an empty or wrong bucket name. Check `aws s3 ls`. |
| `alias/eks/<cluster-name> already exists` | A cluster with the same name was deleted recently and its KMS key name is still reserved. Create `terraform.tfvars` with `cluster_name = "qualibytes-eks-cluster-2"` and run `terraform apply` again. |
| `Error acquiring the state lock` | Another `terraform` command is still running. Wait for it to finish. |

✅ **Checkpoint:** `terraform output` shows the Jenkins URL and the `configure_kubectl` command.

---

## Step 3 — Set up Jenkins (CI)

**What you will do:** Connect Jenkins to GitHub and Docker Hub, and run the pipeline once.

**Why:** After this step, every `git push` tests and builds the app automatically.

### 3.1 Wait for Jenkins to install

The Jenkins server installs Java, Jenkins, Docker, Trivy, AWS CLI, Helm and kubectl by itself. This takes about 5 minutes.

```bash
ssh -i qualibytes-key ubuntu@<jenkins_public_ip>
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
4. commits `ci: deploy image tag <n> [ci skip]` to your fork, with the new tag in `kubernetes/`

That commit triggers Jenkins again. The new build sees that the commit came from Jenkins and stops early with status **NOT_BUILT** (grey). This is on purpose: it stops an endless loop of builds.

> [!NOTE]
> The build ends **UNSTABLE** (yellow) at the Trivy stage. This is expected: the app uses Next.js 14, which no longer gets security updates, so Trivy reports findings. Open the `trivy-*.txt` file in the build's artifacts to see them.

✅ **Checkpoint:** Docker Hub shows both images with the build number as the tag, and your fork has the `ci: deploy image tag` commit.

---

## Step 4 — Connect kubectl to the cluster

**What you will do:** Let `kubectl` on your workstation talk to the new EKS cluster.

Use the **same AWS user** that ran `terraform apply`. Terraform made that user an admin of the cluster.

```bash
cd terraform
$(terraform output -raw configure_kubectl)          # runs: aws eks update-kubeconfig ...
cd ..
kubectl get nodes                                   # 2 nodes, STATUS Ready
kubectl get pods -n kube-system | grep ebs-csi      # the disk driver is Running
```

✅ **Checkpoint:** 2 nodes are `Ready`.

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

Check:

```bash
kubectl get pods -n ingress-nginx     # controller Running
kubectl get pods -n cert-manager      # 3 pods Running
kubectl top nodes                     # shows CPU and memory (wait about 1 minute)
```

✅ **Checkpoint:** All pods are `Running` and `kubectl top nodes` shows numbers.

---

## Step 6 — Create the app secrets

**What you will do:** Create the MongoDB password and the login secret inside the cluster.

**Why:** Passwords never go into Git. In Kubernetes, a Secret is only base64 *encoded*, not encrypted, so anyone who can read the file can read the password. That is why we create the Secret with a script instead of a YAML file in Git.

These are new values for the cluster. The `.env` file from Step 1 was only for Docker Compose on your machine; the cluster cannot read it, and it has its own new MongoDB.

```bash
./scripts/create-k8s-secrets.sh
kubectl get secret qbshop-secrets -n qbshop    # TYPE Opaque, DATA 4
```

The script creates the `qbshop` namespace and the `qbshop-secrets` Secret with 4 values: MongoDB user, MongoDB password, MongoDB connection string and JWT secret. If the Secret already exists, it does nothing, so running it twice is safe.

> Run this **before** Step 7. Without the Secret, the pods cannot start.

✅ **Checkpoint:** `qbshop-secrets` shows `DATA 4`.

---

## Step 7 — Deploy the shop (Argo CD)

**What you will do:** Install Argo CD and point it to the `kubernetes/` folder of your fork.

**Why:** From now on you never run `kubectl apply` for the app. You change Git, and Argo CD changes the cluster.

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

### 7.3 Deploy the shop

```bash
kubectl apply -f argocd/application.yaml
kubectl get applications -n argocd     # qbshop: Synced, Healthy (1-3 minutes)
kubectl get pods -n qbshop -w          # Ctrl+C to stop watching
```

**You should see:**

| Pod | Status | What it is |
|---|---|---|
| `mongodb-0` | `1/1 Running` | The database, with its own disk (EBS volume) |
| `qbshop-...` (2 pods) | `1/1 Running` | The shop |
| `db-migration-...` | `Completed` | Loaded the products, then stopped |

> After your first login, change the admin password in **User Info → Update Password**.

✅ **Checkpoint:** `qbshop` is `Synced` and `Healthy`.

---

## Step 8 — Domain and HTTPS

**What you will do:** Point your domain to the load balancer and get HTTPS certificates.

### 8.1 Find the load balancer address

```bash
kubectl get svc ingress-nginx-controller -n ingress-nginx \
  -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'; echo
```

### 8.2 Add DNS records

At your domain provider, create these **CNAME** records. Each one points to the load balancer address from 8.1.

| Name | For |
|---|---|
| `qbshop` (the host in `kubernetes/10-ingress.yaml`) | the shop |
| `argocd` (the host in `argocd/argocd-ingress.yaml`) | the Argo CD UI |
| `grafana` | Grafana, used in Step 10 |

> A root domain (`example.com` with nothing in front) usually cannot be a CNAME. Use subdomains like the ones above.

### 8.3 Wait for the certificates

When DNS works, cert-manager gets the certificates by itself.

```bash
nslookup qbshop.<your-domain>            # must return the load balancer
kubectl get certificate -n qbshop        # READY True after 1-5 minutes
kubectl get certificate -n argocd        # READY True after 1-5 minutes
```

Open `https://qbshop.<your-domain>` (the shop) and `https://argocd.<your-domain>` (Argo CD).

**If it fails:** a certificate that stays `READY False` almost always means DNS is not ready yet. Check with `nslookup`, wait a few minutes, then run `kubectl describe challenge -n qbshop`.

✅ **Checkpoint:** The shop opens with a padlock 🔒 in the browser.

---

## Step 9 — Check everything

```bash
curl -s https://qbshop.<your-domain>/api/health          # {"status":"ok"}     the app is alive
curl -s https://qbshop.<your-domain>/api/health/ready    # {"status":"ready"}  the app can reach MongoDB
curl -sI http://qbshop.<your-domain> | head -1           # 308 Permanent Redirect   HTTP goes to HTTPS
kubectl get hpa -n qbshop                                # TARGETS shows a %, not <unknown>
```

**Now try the full loop:**

1. Change some text in `src/`, then `git commit` and `git push`.
2. Watch Jenkins build and push the new image, then commit the new tag.
3. Watch Argo CD replace the pods (within about 3 minutes).
4. Refresh the shop and see your change. You did not run a single `kubectl` command.

✅ **Checkpoint:** Your change is live on the website.

---

## Step 10 — Monitoring (Prometheus + Grafana)

**What you will do:** Add graphs and alerts to your cluster, so you can see what is happening and get warned when something breaks.

**Why:** `kubectl` shows you what is happening *right now*. Monitoring keeps a history, shows it as graphs and warns you before users complain.

**The tools, in one line each:**

| Tool | Job |
|---|---|
| **Prometheus** | Collects numbers (CPU, memory, requests, errors) every 30 seconds and stores them |
| **Grafana** | Shows those numbers as dashboards in your browser |
| **Alertmanager** | Receives the alerts from Prometheus, for example "the app is down", and can send them on (e-mail, Slack) |

All three are installed together by one Helm chart, `kube-prometheus-stack`. Argo CD installs it for you from Git, the same way it deploys the shop.

### 10.1 Install

```bash
./scripts/create-grafana-secret.sh            # creates the Grafana password; copy it now
kubectl apply -f monitoring/monitoring-app.yaml
kubectl get applications -n argocd            # wait until monitoring is Synced + Healthy (3-5 min)
kubectl get pods -n monitoring                # all pods Running
```

Turn on traffic numbers from the NGINX Ingress (visitors, errors, speed):

```bash
helm upgrade ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --reuse-values \
  -f monitoring/ingress-nginx-metrics.yaml
```

### 10.2 Open Grafana

1. Make sure the `grafana` CNAME record from Step 8 exists.
2. Wait until the certificate is ready:
   ```bash
   kubectl get certificate -n monitoring   # grafana-tls: READY True
   ```
3. Open **https://grafana.\<your-domain\>**.
4. Log in as **admin** with the password from 10.1. Lost it?
   ```bash
   kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
   ```

### 10.3 Look around

| Open this in Grafana | What it shows |
|---|---|
| Dashboards → **Kubernetes / Compute Resources / Namespace (Pods)**, namespace `qbshop` | CPU and memory of each shop pod |
| Dashboards → **NGINX Ingress controller** | Visitors per second, errors, page speed |
| Dashboards → **Node Exporter / Nodes** | CPU, memory and disk of each server |
| **Alerting → Alert rules** | Our 6 alerts and their state |

Our 6 alerts (in `monitoring/k8s/alert-rules.yaml`):

| Alert | Fires when |
|---|---|
| QbshopAppDown | No shop pod is running for 2 minutes |
| MongoDBDown | The database is not ready for 2 minutes |
| QbshopPodRestarting | A pod restarts more than 3 times in 15 minutes |
| QbshopHighErrorRate | More than 5% of requests fail with a 5xx error |
| QbshopSlowResponses | Pages take more than 1 second (for 95% of visitors) |
| NodeDiskAlmostFull | A server disk is more than 85% full |

### 10.4 Test an alert

Argo CD puts back any change you make by hand. So first, pause it:

```bash
kubectl patch application qbshop -n argocd --type merge -p '{"spec":{"syncPolicy":null}}'
kubectl scale deployment qbshop -n qbshop --replicas=0   # take the shop down
```

Wait 2 minutes. In **Alerting → Alert rules**, `QbshopAppDown` changes from **Pending** to **Firing** 🔴.

Bring everything back:

```bash
kubectl apply -f argocd/application.yaml   # Argo CD is back in control
kubectl get pods -n qbshop -w              # 2 pods return, the alert goes back to Normal
```

> Prometheus and Alertmanager have no web address of their own on purpose: they have no login. Only Grafana, which has a login, is open on the internet.

**If it fails:**

| Problem | Fix |
|---|---|
| `monitoring` stays OutOfSync | Wait 5 minutes (Argo CD tries again). Then run `kubectl describe application monitoring -n argocd`. |
| Grafana pod does not start | You skipped `create-grafana-secret.sh`. Run it, then delete the Grafana pod. |
| `helm upgrade` says *no matches for kind ServiceMonitor* | The monitoring stack is not installed yet. Finish the first part of 10.1. |
| NGINX dashboard is empty | You skipped the `helm upgrade` in 10.1, or nobody has opened the shop yet. |

✅ **Checkpoint:** You logged in to Grafana, saw your pods on a dashboard and watched one alert fire and clear.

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
| Pods show `CreateContainerConfigError` | The Secret is missing | Step 6 |
| `mongodb-0` stays `Pending` | The disk was not created | `kubectl describe pvc -n qbshop`. In the EKS console, check that the `aws-ebs-csi-driver` add-on is *Active* |
| App pods are `0/1 Running` | The app cannot reach MongoDB | `kubectl logs -n qbshop deploy/qbshop` and `kubectl logs -n qbshop mongodb-0` |
| `ImagePullBackOff` | The image name or tag is not on Docker Hub | Check your Docker Hub user in `kubernetes/` and that the pipeline pushed |
| Argo CD: *no matches for kind ClusterIssuer* | cert-manager is not installed | Step 5 |
| Certificate stays `READY False` | DNS does not point to the load balancer yet | Step 8.3 |
| HPA shows `<unknown>` | metrics-server is missing | Step 5 |
| Monitoring problems | | See "If it fails" in Step 10 |

## Teardown — delete everything

**Do this every time you finish.** Delete things **in this order**. The load balancer was created by Kubernetes, not by Terraform; if it still exists, Terraform cannot delete the VPC.

```bash
# 1. Delete the shop (Argo CD stops re-creating it)
kubectl delete -f argocd/application.yaml
kubectl delete namespace qbshop               # also deletes the MongoDB disk

# 2. Delete monitoring
kubectl delete -f monitoring/monitoring-app.yaml
kubectl delete namespace monitoring           # also deletes the Prometheus disk

# 3. Delete the load balancer (wait until the command finishes)
helm uninstall ingress-nginx -n ingress-nginx

# 4. Delete the AWS infrastructure (about 15 minutes)
cd terraform
terraform destroy                             # type "yes"
```

When you are completely done with the project, also delete the S3 state bucket. Then check the AWS console for anything left: **EC2 → Load Balancers** and **EC2 → Volumes** should be empty.

## Security notes and ideas for extra work

**What this project already does right**

- No passwords in Git: `.env` is ignored, and Kubernetes Secrets are created by a script.
- The login token is in an `httpOnly`, `Secure` cookie that JavaScript cannot read.
- Prices and totals are always calculated on the server.
- Admin pages and APIs check the user's role.
- Containers run as a normal user, not as root.
- MongoDB needs a password and cannot be reached from outside the cluster.
- Worker nodes are in private subnets.
- Every image is scanned by Trivy before it is pushed.

**Known limits: good tasks if you want to go further**

| Limit | Why it matters | What you could do |
|---|---|---|
| Next.js 14 no longer gets security updates | Trivy keeps reporting findings | Upgrade to a supported Next.js, then set `failOnVulnerabilities: true` in the `Jenkinsfile` |
| The community NGINX Ingress controller was retired in March 2026 | It is the front door of the cluster | Move to the Gateway API or another maintained Ingress controller |
| Secrets are created by a script | Nothing records who changed them | Use External Secrets Operator with AWS Secrets Manager, or Sealed Secrets |
| MongoDB is one pod and the app uses the admin user | No high availability, too many permissions | A MongoDB replica set or a managed database, and an app user with access to one database only |
| Spot nodes and one NAT gateway | Cheaper, but less reliable | On-demand nodes and one NAT gateway per zone for production |
| Jenkins is open to the whole internet (`admin_cidr = 0.0.0.0/0`) | Anyone can try to log in | Set `admin_cidr` to your IP (`/32`), or use a VPN |
| Alerts are only shown in Grafana | Nobody is told at night | Add a Slack or e-mail receiver to Alertmanager |
| No central logs | Logs of a deleted pod are lost | Add Grafana Loki and view logs in the same Grafana |
| The app has no metrics of its own | Only traffic seen by NGINX is measured | Add `prom-client` to the app and a ServiceMonitor for `/api/metrics` |
