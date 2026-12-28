# 🛍️ QualiBytesShop — End-to-End DevOps Project

QualiBytesShop is a full-stack e-commerce app (Next.js 14, TypeScript, MongoDB). In this project you take it from source code to a live HTTPS website on AWS, using the tools you learned in the course:

| Topic | Tool | Where in this repository |
|---|---|---|
| Containers | Docker, multi-stage builds | `Dockerfile`, `scripts/Dockerfile.migration` |
| Local environment | Docker Compose | `docker-compose.yml` |
| Infrastructure as Code | Terraform (VPC, EKS, EC2, IAM, S3 state) | `terraform/` |
| Cloud | AWS | `terraform/` |
| Continuous Integration | Jenkins, shared library | `Jenkinsfile`, [jenkins-shared-library](https://github.com/Satyams-git/jenkins-shared-library) |
| Testing | Jest unit tests | `tests/` |
| DevSecOps | Trivy image scanning | `Jenkinsfile` (Security Scan stage) |
| Orchestration | Kubernetes (StatefulSet, Deployment, Job, HPA, probes) | `kubernetes/` |
| Ingress and TLS | NGINX Ingress Controller, cert-manager, Let's Encrypt | `kubernetes/10-ingress.yaml`, `kubernetes/00-cluster-issuer.yml` |
| GitOps / Continuous Delivery | Argo CD | `argocd/` |
| Package management | Helm (cluster add-ons) | Step 5 below |
| Monitoring and alerting | Prometheus, Grafana, Alertmanager (kube-prometheus-stack) | `monitoring/` |

---

## Table of contents

1. [Architecture](#architecture)
2. [Repository layout](#repository-layout)
3. [Before you start](#before-you-start)
4. [Step 0 — Fork and personalise](#step-0--fork-and-personalise)
5. [Step 1 — Run locally with Docker Compose](#step-1--run-locally-with-docker-compose)
6. [Step 2 — Create the AWS infrastructure with Terraform](#step-2--create-the-aws-infrastructure-with-terraform)
7. [Step 3 — Set up Jenkins (CI)](#step-3--set-up-jenkins-ci)
8. [Step 4 — Connect kubectl to EKS](#step-4--connect-kubectl-to-eks)
9. [Step 5 — Install the cluster add-ons with Helm](#step-5--install-the-cluster-add-ons-with-helm)
10. [Step 6 — Create the application secrets](#step-6--create-the-application-secrets)
11. [Step 7 — Deploy with Argo CD (CD)](#step-7--deploy-with-argo-cd-cd)
12. [Step 8 — DNS and HTTPS](#step-8--dns-and-https)
13. [Step 9 — Verify everything](#step-9--verify-everything)
14. [Step 10 — Monitoring with Prometheus and Grafana](#step-10--monitoring-with-prometheus-and-grafana)
15. [Troubleshooting](#troubleshooting)
16. [Teardown](#teardown-do-not-skip-this)
17. [Security notes and known limitations](#security-notes-and-known-limitations)

---

## Architecture

```mermaid
flowchart LR
    dev([Developer]) -- git push --> gh[(GitHub<br/>app repo)]
    gh -- webhook --> jenkins[Jenkins on EC2]

    subgraph CI [Jenkins pipeline]
      direction TB
      t[Unit tests] --> b[Build images] --> s[Trivy scan] --> p[Push to Docker Hub] --> u[Update image tags<br/>in kubernetes/]
    end
    jenkins --> CI
    p --> hub[(Docker Hub)]
    u -- commit --> gh

    subgraph EKS [AWS EKS cluster - private subnets]
      argo[Argo CD] --> app[QBShop pods<br/>Deployment + HPA]
      argo --> mongo[(MongoDB<br/>StatefulSet + EBS volume)]
      argo --> job[Migration Job]
      ing[NGINX Ingress<br/>+ cert-manager TLS] --> app
      app --> mongo
      prom[Prometheus + Grafana<br/>+ Alertmanager] -. scrapes .-> ing
      prom -. scrapes .-> app
    end

    argo -- watches --> gh
    hub -- image pull --> app
    user([Shop visitor]) -- HTTPS --> lb[AWS Load Balancer] --> ing
```

**How a change reaches production**

1. You push code to GitHub. The webhook starts the Jenkins pipeline.
2. Jenkins runs the unit tests, builds two images (the app and the database migration), scans them with Trivy and pushes them to Docker Hub with the build number as the tag.
3. Jenkins commits the new tag into `kubernetes/*.yaml`. **Jenkins never touches the cluster.**
4. Argo CD sees the commit and applies the manifests. Kubernetes rolls out the new pods.
5. After every sync, Argo CD runs the migration Job, which loads the product catalogue into MongoDB.

The app itself has three tiers: the Next.js pages (presentation), the Next.js API routes under `src/app/api` (application) and MongoDB (data).

## Repository layout

```
.
├── src/                    # Next.js app (pages, components, API routes)
│   ├── app/api/            #   REST API: auth, products, cart, orders, health
│   └── lib/                #   DB connection, auth helpers, validation, pricing
├── tests/                  # Jest unit tests (npm test)
├── scripts/
│   ├── migrate-data.ts           # Loads .db/db.json into MongoDB
│   ├── Dockerfile.migration      # Image for the migration Job
│   ├── create-k8s-secrets.sh     # Creates the Kubernetes Secret (Step 6)
│   └── create-grafana-secret.sh  # Creates the Grafana admin Secret (Step 10)
├── .db/db.json             # Product catalogue (seed data)
├── Dockerfile              # App image (multi-stage, non-root)
├── docker-compose.yml      # Local environment
├── .env.example            # Template for your local .env
├── Jenkinsfile             # CI pipeline
├── kubernetes/             # Manifests that Argo CD deploys
├── argocd/                 # Argo CD Application, UI Ingress and server settings
├── monitoring/             # Prometheus, Grafana, alert rules (Step 10)
├── terraform/              # AWS infrastructure (see terraform/README.md)
└── CHANGE-ME.md            # Every value you must replace with your own
```

## Before you start

### Accounts

- **AWS** account with permission to create VPC, EC2, EKS and IAM resources
- **GitHub** account
- **Docker Hub** account, with an [access token](https://docs.docker.com/security/for-developers/access-tokens/) (use the token, not your password)
- A **domain name** you control (any cheap domain works), for HTTPS in Step 8

### Tools on your laptop (or a Linux workstation)

| Tool | Check |
|---|---|
| Git | `git --version` |
| Docker with the Compose plugin | `docker compose version` |
| AWS CLI v2, configured with `aws configure` (region `ap-south-1`) | `aws sts get-caller-identity` |
| Terraform 1.10 or later | `terraform version` |
| kubectl | `kubectl version --client` |
| Helm 3 | `helm version` |
| OpenSSL | `openssl version` |

> [!WARNING]
> **This project costs money.** The EKS control plane, the NAT gateway, the load balancer and the EC2 instances are billed per hour while they exist. Do the whole project in one or two sittings, and **always run the [Teardown](#teardown-do-not-skip-this) at the end.**
> Set up an [AWS Budget alert](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-create.html) before you start.

## Step 0 — Fork and personalise

1. Fork **both** repositories to your GitHub account:
   - this app repository
   - [jenkins-shared-library](https://github.com/Satyams-git/jenkins-shared-library). You do not need to change anything in it.
2. Clone **your** fork of the app:
   ```bash
   git clone https://github.com/<your-user>/Qualibytes-Ecommerce.git
   cd Qualibytes-Ecommerce
   ```
3. Follow **[CHANGE-ME.md](CHANGE-ME.md)**: replace the Docker Hub user, domain, e-mail and repository URL with yours, then commit and push.

## Step 1 — Run locally with Docker Compose

Always get the app running locally before you deploy it anywhere.

```bash
cp .env.example .env
```

Open `.env` and fill in the two empty values:

```bash
openssl rand -hex 16   # paste as MONGO_ROOT_PASSWORD
openssl rand -hex 32   # paste as JWT_SECRET
```

Start everything:

```bash
docker compose up -d --build     # the first build takes several minutes
docker compose ps                # mongodb: healthy, migration: exited (0), app: healthy
docker compose logs migration    # should end with "Migration completed successfully"
```

Open <http://localhost:3000>, register a user, add products to the cart and place an order.

**What is going on:** Compose starts MongoDB, waits until it is *healthy*, runs the migration container once, and starts the app only after the migration *completed successfully* (`depends_on` conditions in `docker-compose.yml`).

Optional, without Docker: `npm ci`, `npm test`, `npm run dev`.

Stop and clean up:

```bash
docker compose down -v    # -v also deletes the database volume
```

## Step 2 — Create the AWS infrastructure with Terraform

Terraform creates a VPC, an EKS cluster (worker nodes in private subnets, EBS CSI driver included) and an EC2 instance for Jenkins. The details are in **[terraform/README.md](terraform/README.md)**.

```bash
cd terraform

# SSH key pair for the Jenkins server
ssh-keygen -t ed25519 -f qualibytes-key -N ""

# S3 bucket for the Terraform state (bucket names are global: make yours unique)
BUCKET="tfstate-qbshop-$(whoami)-$RANDOM"
aws s3api create-bucket --bucket "$BUCKET" --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-bucket-versioning --bucket "$BUCKET" \
  --versioning-configuration Status=Enabled
echo "$BUCKET"   # copy this name

cp backend.hcl.example backend.hcl              # paste the bucket name
# Optional: cp terraform.tfvars.example terraform.tfvars  (to restrict admin_cidr to your IP)

terraform init -backend-config=backend.hcl
terraform plan
terraform apply          # about 15-20 minutes
terraform output
```

The outputs give you the Jenkins URL, the SSH command and the `kubectl` command for the next steps.

## Step 3 — Set up Jenkins (CI)

### 3.1 Wait for the tools to install

The EC2 instance installs Jenkins, Docker, Trivy and the other tools on first boot. This takes about 5 minutes.

```bash
ssh -i qualibytes-key ubuntu@<jenkins_public_ip>
sudo tail -f /var/log/cloud-init-output.log    # wait for "Installation complete"
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```

### 3.2 First login

Open `http://<jenkins_public_ip>:8080`, paste the initial admin password, choose **Install suggested plugins** and create your admin user.

Then install these plugins (**Manage Jenkins → Plugins → Available**): **GitHub Integration** (webhook trigger) and **Workspace Cleanup** (if it is not already installed).

### 3.3 Credentials

**Manage Jenkins → Credentials → System → Global credentials → Add Credentials**

| ID | Kind | Username | Password |
|---|---|---|---|
| `docker-hub-credentials` | Username with password | Docker Hub username | Docker Hub **access token** |
| `github-credentials` | Username with password | GitHub username | GitHub [personal access token](https://github.com/settings/tokens) with write access to your app fork (fine-grained: *Contents: Read and write*) |

### 3.4 Shared library

**Manage Jenkins → System → Global Trusted Pipeline Libraries → Add**

- Name: `Shared`
- Default version: `main`
- Retrieval method: **Modern SCM → Git**, Project repository: `https://github.com/<your-user>/jenkins-shared-library.git`

The `Jenkinsfile` loads a fixed release of the library, `@Library('Shared@v2.0.0')`. Make sure your fork has that tag: forks copy tags, or you can create it with `git tag v2.0.0 && git push origin v2.0.0`.

### 3.5 Pipeline job

**New Item → name `qbshop` → Pipeline → OK**

- **Build Triggers:** tick *GitHub hook trigger for GITScm polling*
- **Pipeline:** *Pipeline script from SCM*
  - SCM: Git, Repository URL: your app fork, Credentials: `github-credentials`
  - Branch: `*/main`
  - Script Path: `Jenkinsfile`

### 3.6 GitHub webhook

In **your app fork → Settings → Webhooks → Add webhook**:

- Payload URL: `http://<jenkins_public_ip>:8080/github-webhook/` (the trailing slash matters)
- Content type: `application/json`
- Events: *Just the push event*

By default the Jenkins security group is open to everyone (`admin_cidr = 0.0.0.0/0`), so GitHub can always reach it. See [Security notes](#security-notes-and-known-limitations).

### 3.7 First build

Click **Build Now**. A successful run:

1. runs the unit tests,
2. builds, scans and pushes `<you>/qbshop-app:<build-number>` and `<you>/qbshop-migration:<build-number>`,
3. pushes a commit `ci: deploy image tag <n> [ci skip]` that updates `kubernetes/`.

That commit fires the webhook again. The next build sees that the commit came from Jenkins, and stops in the *Skip CI Commits* stage with status **NOT_BUILT**. This is what prevents an endless build loop.

> [!NOTE]
> The build is expected to end **UNSTABLE** (yellow) at the Trivy stage: the app still uses Next.js 14, which no longer gets security fixes. Open the archived `trivy-*.txt` report to see the findings. See [Security notes](#security-notes-and-known-limitations).

## Step 4 — Connect kubectl to EKS

Run this on your laptop, with the **same AWS identity** that ran `terraform apply`. Terraform gave that identity admin access to the cluster.

```bash
aws eks update-kubeconfig --region ap-south-1 --name qualibytes-eks-cluster
kubectl get nodes                                   # 2 nodes, STATUS Ready
kubectl get pods -n kube-system | grep ebs-csi      # EBS CSI driver running
```

## Step 5 — Install the cluster add-ons with Helm

```bash
# NGINX Ingress Controller - creates the AWS load balancer
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --create-namespace

# cert-manager - gets TLS certificates from Let's Encrypt
helm repo add jetstack https://charts.jetstack.io
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set crds.enabled=true

# metrics-server - CPU/memory metrics, needed by the HorizontalPodAutoscaler
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm install metrics-server metrics-server/metrics-server --namespace kube-system

helm repo update
kubectl get pods -n ingress-nginx
kubectl get pods -n cert-manager
kubectl top nodes        # works once metrics-server is ready (about 1 minute)
```

## Step 6 — Create the application secrets

Passwords and keys are **not** stored in Git. Create them directly in the cluster:

```bash
./scripts/create-k8s-secrets.sh
kubectl get secret qbshop-secrets -n qbshop
```

The script generates a random MongoDB password and JWT secret, and creates the `qbshop` namespace and the `qbshop-secrets` Secret. Run it **before** the first Argo CD sync, or the pods cannot start.

## Step 7 — Deploy with Argo CD (CD)

```bash
# Install Argo CD
kubectl create namespace argocd
kubectl apply -n argocd --server-side \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl wait --for=condition=available deployment --all -n argocd --timeout=300s

# Admin password (user: admin)
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath="{.data.password}" | base64 -d; echo

# UI over HTTPS on its own domain, through the NGINX Ingress
kubectl apply -f argocd/argocd-cmd-params-cm.yaml
kubectl -n argocd rollout restart deployment argocd-server
kubectl apply -f argocd/argocd-ingress.yaml
```

The UI opens at `https://argocd.<your-domain>` once DNS and the certificate are ready (Step 8). Until then, check the deployment with `kubectl`.

Create the Application. It is defined in Git, like everything else:

```bash
kubectl apply -f argocd/application.yaml
kubectl get applications -n argocd     # SYNC STATUS: Synced, HEALTH: Healthy
kubectl get pods -n qbshop -w
```

You should see `mongodb-0` (1/1 Running), two `qbshop-...` pods (1/1 Running) and a `db-migration-...` pod (Completed).

> After the first login, change the admin password in **User Info → Update Password**. To limit who can reach the UI, uncomment `whitelist-source-range` in `argocd/argocd-ingress.yaml`.

## Step 8 — DNS and HTTPS

Get the address of the load balancer:

```bash
kubectl get svc ingress-nginx-controller -n ingress-nginx \
  -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'; echo
```

At your DNS provider, create two **CNAME** records that point to that address:

| Name | Used by |
|---|---|
| the host in `kubernetes/10-ingress.yaml` (for example `qbshop`) | the shop |
| the host in `argocd/argocd-ingress.yaml` (for example `argocd`) | the Argo CD UI |

> A root domain (`example.com` without a subdomain) usually cannot be a CNAME. Use a subdomain such as `shop.example.com`, or your provider's ALIAS/ANAME record, and remove any host you don't use from `10-ingress.yaml`.

When DNS works, cert-manager completes the Let's Encrypt challenge automatically:

```bash
nslookup <your-domain>                    # must return the load balancer
kubectl get certificate -n qbshop         # READY: True after 1-5 minutes
kubectl get certificate -n argocd         # READY: True after 1-5 minutes
```

Open `https://<your-domain>` for the shop and `https://argocd.<your-domain>` for Argo CD.

## Step 9 — Verify everything

```bash
# Health endpoints
curl -s https://<your-domain>/api/health           # {"status":"ok"}
curl -s https://<your-domain>/api/health/ready     # {"status":"ready"}  (MongoDB reachable)

# HTTP is redirected to HTTPS
curl -sI http://<your-domain> | head -1            # 308 Permanent Redirect

# Autoscaler has CPU metrics
kubectl get hpa -n qbshop                          # TARGETS shows a percentage, not <unknown>
```

**Try the full GitOps loop:** change some text in `src/`, commit and push. Watch Jenkins build, push the image and commit the new tag. Then watch Argo CD roll out the new pods, with no `kubectl` from you.

## Step 10 — Monitoring with Prometheus and Grafana

Health probes and `kubectl top` only show the current state. This step adds history, dashboards and alerts, deployed the GitOps way through Argo CD.

| Layer | What you get | Where |
|---|---|---|
| 1. kube-prometheus-stack | Prometheus (collects and stores metrics), Grafana (dashboards), Alertmanager (alerts), node-exporter (node CPU, memory, disk), kube-state-metrics (state of pods and deployments) | `monitoring/monitoring-app.yaml` |
| 2. Shop traffic metrics | Requests per second, 5xx errors and response times from the NGINX Ingress, without changing the app | `monitoring/ingress-nginx-metrics.yaml`, `monitoring/k8s/dashboards/` |
| 3. Grafana over HTTPS | `https://grafana.<your-domain>` with a Let's Encrypt certificate | Grafana Ingress in `monitoring/monitoring-app.yaml` |
| 4. Alert rules | App down, MongoDB down, pods restarting, 5xx error rate, slow responses, node disk full | `monitoring/k8s/alert-rules.yaml` |

```bash
# 1. Grafana admin password (random, stored only in the cluster)
./scripts/create-grafana-secret.sh

# 2. Deploy the stack with Argo CD
kubectl apply -f monitoring/monitoring-app.yaml
kubectl get applications -n argocd          # monitoring: Synced, Healthy (3-5 minutes)
kubectl get pods -n monitoring

# 3. NGINX Ingress metrics (needs the ServiceMonitor CRD from step 2)
helm upgrade ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx --reuse-values \
  -f monitoring/ingress-nginx-metrics.yaml
```

At your DNS provider, add a third **CNAME** record, `grafana`, pointing to the same load balancer as in Step 8. Then:

```bash
kubectl get certificate -n monitoring       # grafana-tls: READY True
```

Open `https://grafana.<your-domain>` and log in as `admin` with the password the script printed. To read it again:

```bash
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

**What to look at in Grafana**

- **Dashboards → Kubernetes / Compute Resources / Namespace (Pods)**, namespace `qbshop`: CPU and memory of every pod. Run the load test from the HPA demo and watch the graph rise.
- **Dashboards → NGINX Ingress controller**: requests per second, success rate and latency for `qbshop-ingress`.
- **Dashboards → Node Exporter / Nodes**: CPU, memory and disk of each worker node.
- **Alerting → Alert rules**: the rules from `monitoring/k8s/alert-rules.yaml` and their state (Normal, Pending, Firing).

**Test an alert.** Argo CD's `selfHeal` would undo a manual change within seconds, so pause it first:

```bash
# Pause automatic sync for the app, then take the app down
kubectl patch application qbshop -n argocd --type merge -p '{"spec":{"syncPolicy":null}}'
kubectl scale deployment qbshop -n qbshop --replicas=0
```

After about 2 minutes, `QbshopAppDown` goes from *Pending* to *Firing* in **Alerting → Alert rules**. Then restore everything from Git:

```bash
kubectl apply -f argocd/application.yaml     # automatic sync and selfHeal are back
kubectl get pods -n qbshop -w                # two pods again, the alert resolves
```

> Prometheus and Alertmanager have no Ingress on purpose: they have no login of their own. Grafana, which has a login, is the only UI that is exposed. To send alerts to Slack or e-mail, add a receiver to the Alertmanager configuration (`alertmanager.config` in the chart values) and keep the webhook URL in a Secret.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `docker compose up` stops with *Set MONGO_ROOT_PASSWORD in .env* | `.env` missing or incomplete | `cp .env.example .env` and fill it in |
| Login works on Compose over `http://<ip>:3000` but you are logged out right away | Browser rejects the `Secure` cookie on plain HTTP | Keep `COOKIE_SECURE=false` in `.env` for HTTP. Kubernetes uses HTTPS and `true` |
| Jenkins page does not load | Jenkins is still installing, or `admin_cidr` does not include your IP | Check `/var/log/cloud-init-output.log`. If you restricted `admin_cidr`, update it and `terraform apply` |
| `permission denied ... docker.sock` in Jenkins | Jenkins was not restarted after joining the `docker` group | `sudo systemctl restart jenkins` |
| Webhook shows a red ✗ in GitHub | Wrong URL, or Jenkins not reachable | URL must end in `/github-webhook/`. Check the security group |
| Build fails at *Update Kubernetes Manifests* with 403 | GitHub token cannot write to the repo | Token needs *Contents: Read and write* on your fork |
| Pods in `CreateContainerConfigError` | Secret missing | Run `./scripts/create-k8s-secrets.sh` (Step 6) |
| `mongodb-0` stays `Pending` | Volume not created | `kubectl describe pvc -n qbshop`. Check that the `aws-ebs-csi-driver` add-on is *Active* in the EKS console |
| App pods `0/1 Running` | Readiness probe: MongoDB not reachable | `kubectl logs -n qbshop deploy/qbshop` and `kubectl logs -n qbshop mongodb-0` |
| `ImagePullBackOff` | Image name or tag does not exist on Docker Hub | Check the Docker Hub user in the manifests and that the pipeline pushed |
| Argo CD: *no matches for kind ClusterIssuer* | cert-manager not installed | Step 5 |
| Certificate stays `READY: False` | DNS not pointing to the load balancer yet | `kubectl describe challenge -n qbshop`. Wait for DNS, then check again |
| HPA shows `<unknown>` | metrics-server missing | Step 5 |
| Argo CD app `monitoring` stays *OutOfSync* or *Degraded* | First sync is still installing CRDs, or a pod cannot start | Wait 3-5 minutes (it retries). Then `kubectl get pods -n monitoring` and `kubectl describe` the pod that is not Running |
| Grafana pod in `CreateContainerConfigError` | Admin Secret missing | `./scripts/create-grafana-secret.sh` |
| `helm upgrade ingress-nginx` fails with *no matches for kind ServiceMonitor* | Monitoring stack not installed yet | Do step 2 of Step 10 first |
| NGINX dashboard is empty | Ingress metrics not enabled, or no traffic yet | Step 10, step 3. Then open the shop a few times |

## Teardown (do not skip this)

Delete things in this order. The load balancer was created by Kubernetes, not Terraform: if it still exists, `terraform destroy` cannot delete the VPC.

```bash
# 1. Stop Argo CD from re-creating the app, then delete it
kubectl delete -f argocd/application.yaml
kubectl delete namespace qbshop            # also deletes the MongoDB EBS volume claim

# 2. Delete the monitoring stack (also deletes the Prometheus EBS volume claim)
kubectl delete -f monitoring/monitoring-app.yaml
kubectl delete namespace monitoring

# 3. Delete the load balancer (wait until this command returns)
helm uninstall ingress-nginx -n ingress-nginx

# 4. Delete the infrastructure (about 15 minutes)
cd terraform
terraform destroy
```

Finally, delete the S3 state bucket if you are completely done, and check the AWS console (EC2 → Load Balancers, EC2 → Volumes) for anything left over.

## Security notes and known limitations

**What this project already does**

- No secrets in Git: `.env` is ignored, and Kubernetes secrets are created with a script (Step 6).
- The login token lives in an `httpOnly`, `Secure` cookie that JavaScript cannot read.
- Prices and totals are always calculated on the server from the database.
- Admin-only API routes check the user's role. Redirects after login only go to paths on the same site.
- Containers run as a non-root user. MongoDB requires a password and is not exposed outside the cluster.
- Worker nodes are in private subnets.
- Every image is scanned by Trivy before it is pushed.

**Known limitations, good topics for an extension task**

| Limitation | Why it matters | Next step |
|---|---|---|
| **Next.js 14 is end-of-life.** 14.2.35 is the last release of that line. | Some published vulnerabilities are only fixed in Next.js 15+. This project switches off the affected features it does not need (image optimisation, Server Actions), but Trivy still reports the package. | Upgrade to a supported Next.js version, then set `failOnVulnerabilities: true` in the Jenkinsfile |
| **The community Ingress NGINX controller was retired in March 2026** and no longer receives security fixes. | It is the internet-facing entry point of the cluster. | Migrate to the Gateway API with a maintained implementation, or another maintained Ingress controller |
| Secrets are created by a script | The values exist only in the cluster, and nothing records who changed them | External Secrets Operator with AWS Secrets Manager, or Sealed Secrets |
| MongoDB is a single pod using the root user | No high availability, and too many privileges for the app | A MongoDB replica set or a managed database, and a dedicated app user with `readWrite` on one database |
| Spot nodes and one NAT gateway | Cheaper, but less resilient | On-demand nodes and one NAT gateway per AZ for production |
| Jenkins SSH and UI are open to everyone (`admin_cidr = 0.0.0.0/0`) | Anyone can reach the Jenkins login page and try passwords | Set `admin_cidr` to your IP (`/32`), or put Jenkins behind a VPN |
| Alerts are only shown in Grafana | Nobody is notified at night | Add a Slack or e-mail receiver to Alertmanager |
| No central logging | Logs of a deleted pod are lost | A log stack such as Grafana Loki, shown in the same Grafana |
| The app has no metrics endpoint of its own | Only traffic seen by NGINX is measured | Add `prom-client` to the app and a ServiceMonitor for `/api/metrics` |
