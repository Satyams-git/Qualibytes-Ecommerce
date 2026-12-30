# CHANGE-ME checklist

This repository contains the trainer's own values: Docker Hub user `satyamsri`, domain `recruitingknights.com`, and so on. Replace them with **yours** before you run anything. Every place that needs a change is also marked with a `CHANGE-ME` comment in the file itself.

## 1. Values committed in the repository

| File | What to change | Example |
|---|---|---|
| `Jenkinsfile` | `DOCKERHUB_USER` | `DOCKERHUB_USER = 'rahul123'` |
| `kubernetes/base/08-qbshop-deployment.yaml` | Docker Hub user in `image:` | `image: rahul123/qbshop-app` |
| `kubernetes/base/12-migration-job.yaml` | Docker Hub user in `image:` | `image: rahul123/qbshop-migration` |
| `kubernetes/overlays/dev/image-tags.yaml` | Docker Hub user in both `image:` lines (keep the tag) | `image: rahul123/qbshop-app:3` |
| `kubernetes/overlays/prod/image-tags.yaml` | Docker Hub user in both `image:` lines (keep the tag) | `image: rahul123/qbshop-app:3` |
| `kubernetes/base/10-ingress.yaml` | Prod domain (in `tls.hosts` **and** `rules.host`) | `shop.rahul-devops.online` |
| `kubernetes/overlays/dev/kustomization.yaml` | Dev domain (both `value:` lines of the Ingress patch) | `shop-dev.rahul-devops.online` |
| `kubernetes/cluster/cluster-issuer.yaml` | Your e-mail address for Let's Encrypt | `rahul@gmail.com` |
| `argocd/application.yaml` | `repoURL` in **both** applications: your fork | `https://github.com/rahul123/Qualibytes-Ecommerce.git` |
| `argocd/argocd-ingress.yaml` | Domain for the Argo CD UI (in `tls.hosts` **and** `rules.host`) | `argocd.rahul-devops.online` |
| `monitoring/monitoring-app.yaml` | Grafana domain (in `hosts` **and** `tls.hosts`) and the second `repoURL` (your fork) | `grafana.rahul-devops.online`, `https://github.com/rahul123/Qualibytes-Ecommerce.git` |
| `monitoring/k8s/slack-alerts.yaml` | `channel:` only if your Slack channel is not `#qbshop-alerts` | `#rahul-alerts` |

Commit and push these changes to **your fork**.

Then check that nothing was missed. This command should print nothing:

```bash
grep -rnE "satyamsri|recruitingknights|satyam\.du\.in|Satyams-git" \
  --exclude-dir=node_modules --exclude-dir=.git \
  --exclude=CHANGE-ME.md --exclude=README.md .
```

## 1b. Values you get from Terraform (after README step 2)

| File | What to change | Get it with |
|---|---|---|
| `kubernetes/base/13-mongodb-backup.yaml` | `eks.amazonaws.com/role-arn` | `terraform -chdir=terraform output -raw mongodb_backup_role_arn` |
| `kubernetes/base/13-mongodb-backup.yaml` | `BACKUP_BUCKET` | `terraform -chdir=terraform output -raw mongodb_backup_bucket` |

Both contain your AWS account ID. The example value `123456789012` must not stay in the file.

## 2. Files you create yourself (never committed)

These files are listed in `.gitignore` because they contain secrets or personal settings.

| File | Create it from | Contents |
|---|---|---|
| `.env` | `.env.example` | MongoDB password and JWT secret, for local Docker Compose |
| `terraform/terraform.tfvars` (optional) | `terraform/terraform.tfvars.example` | `admin_cidr`, only to restrict Jenkins to your IP |
| `terraform/backend.hcl` | `terraform/backend.hcl.example` | Name of your S3 bucket for the Terraform state |
| `terraform/qualibytes-key` and `.pub` | `ssh-keygen` (see README, step 2) | SSH key pair for the Jenkins server |

## 3. Settings outside the repository

| Where | What |
|---|---|
| Shared library | Fork `jenkins-shared-library`. You do **not** need to edit any file in it: every value comes from the Jenkinsfile. |
| Jenkins → Global Trusted Pipeline Libraries | URL of your library fork |
| Jenkins → pipeline job | URL of your app fork, branch `*/main` |
| Jenkins → Credentials | `docker-hub-credentials` and `github-credentials` (your own tokens) |
| GitHub → your fork → Settings → Webhooks | `http://<jenkins-ip>:8080/github-webhook/` |
| GitHub → your fork → Actions | Enable workflows (pull request checks) |
| GitHub → your fork → Settings → Branches | Protection rule for `main` (README step 3.8) |
| AWS Secrets Manager | `qbshop/dev`, `qbshop/prod`, `qbshop/monitoring` (created by `scripts/create-aws-secrets.sh`) |
| Slack | An incoming webhook for your alerts channel (README step 10.1) |
| Your DNS provider | Four CNAME records (shop prod, shop dev, Argo CD, Grafana) to the load balancer address |
