# Terraform — AWS infrastructure

This folder creates everything QualiBytesShop needs on AWS:

| File | Creates |
|---|---|
| `vpc.tf` | VPC with public, private and intra subnets in 2 availability zones, and one NAT gateway |
| `eks.tf` | EKS cluster, a Spot managed node group in the **private** subnets, the core add-ons and the EBS CSI driver (with its own IAM role) |
| `ec2.tf` | Jenkins server (Ubuntu 24.04) in a public subnet, with a security group that only allows **your** IP and GitHub webhooks |
| `install_tools.sh` | First-boot script for the Jenkins server: Java 21, Jenkins, Docker, Trivy, AWS CLI, Helm, kubectl |
| `backend.tf` | Stores the state in S3 instead of on your laptop |
| `variables.tf` | All inputs. Only `admin_cidr` has no default |
| `outputs.tf` | Jenkins URL, SSH command, kubectl command |

## Usage

```bash
cd terraform

# 1. SSH key for the Jenkins server (no passphrase, for the lab)
ssh-keygen -t ed25519 -f qualibytes-key -N ""

# 2. S3 bucket for the state (bucket names are global: make yours unique)
BUCKET="tfstate-qbshop-$(whoami)-$RANDOM"
aws s3api create-bucket --bucket "$BUCKET" --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-bucket-versioning --bucket "$BUCKET" \
  --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

cp backend.hcl.example backend.hcl                # put $BUCKET in it
cp terraform.tfvars.example terraform.tfvars      # put your IP in it

# 3. Create everything (EKS takes about 15 minutes)
terraform init -backend-config=backend.hcl
terraform plan
terraform apply

# 4. Useful outputs
terraform output
```

## Design choices

- **Worker nodes in private subnets.** They have no public IP. Traffic from users arrives through the load balancer created by the NGINX Ingress Controller.
- **One NAT gateway** (`single_nat_gateway = true`). This halves the NAT cost. Production setups use one per availability zone, so that losing a zone does not cut off internet access.
- **Spot instances** for the nodes are much cheaper. AWS can reclaim them at short notice, which is fine for a lab.
- **EBS CSI driver with IRSA.** The driver gets its own IAM role, through the cluster's OIDC provider, with only the EBS permissions it needs. Without the driver, MongoDB's volume is never created and the pod stays `Pending`.
- **`kubernetes_version`** defaults to a version in EKS *standard* support. Versions in *extended* support cost several times more per hour.
- **The security group never uses `0.0.0.0/0` for inbound traffic.** SSH and the Jenkins UI are open to `admin_cidr` only. Port 8080 is also open to GitHub's webhook ranges.

If your public IP changes (home internet, mobile hotspot), update `admin_cidr` in `terraform.tfvars` and run `terraform apply` again.

## Clean up

Delete the Kubernetes load balancer first, then the infrastructure. See **Teardown** in the main README.

```bash
terraform destroy
```

The S3 state bucket is not managed by Terraform. Delete it yourself when you no longer need it.
