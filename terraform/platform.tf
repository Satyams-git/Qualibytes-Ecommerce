# =============================================================
# AWS resources used by workloads inside the cluster
#
#   1. External Secrets Operator: an IAM role that may READ the secrets
#      "qbshop/*" in AWS Secrets Manager (and nothing else).
#   2. MongoDB backups: an S3 bucket, plus an IAM role that may write
#      backups to it and read them back for a restore.
#
# Both roles use IRSA (IAM Roles for Service Accounts): only one named
# Kubernetes ServiceAccount can assume each role, so no AWS access keys
# are stored in the cluster. The secrets themselves are NOT created here,
# so their values never end up in the Terraform state file
# (scripts/create-aws-secrets.sh creates them).
# =============================================================

data "aws_caller_identity" "current" {}

locals {
  # Account ID in the name keeps the bucket name globally unique
  backup_bucket_name = "qbshop-backups-${data.aws_caller_identity.current.account_id}"
}

# -------------------------------------------------------------
# 1. External Secrets Operator
# -------------------------------------------------------------
resource "aws_iam_policy" "external_secrets" {
  name        = "${local.name}-external-secrets"
  description = "Read the QualiBytesShop secrets in AWS Secrets Manager"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "secretsmanager:GetSecretValue",
        "secretsmanager:DescribeSecret",
      ]
      # Secrets Manager adds a random suffix to every secret ARN
      Resource = "arn:aws:secretsmanager:${var.aws_region}:${data.aws_caller_identity.current.account_id}:secret:qbshop/*"
    }]
  })
}

module "external_secrets_irsa" {
  source  = "terraform-aws-modules/iam/aws//modules/iam-role-for-service-accounts-eks"
  version = "~> 5.60"

  role_name = "${local.name}-external-secrets"
  role_policy_arns = {
    secrets = aws_iam_policy.external_secrets.arn
  }

  oidc_providers = {
    main = {
      provider_arn = module.eks.oidc_provider_arn
      # Helm release "external-secrets" in namespace "external-secrets"
      namespace_service_accounts = ["external-secrets:external-secrets"]
    }
  }
}

# -------------------------------------------------------------
# 2. MongoDB backups
# -------------------------------------------------------------
resource "aws_s3_bucket" "mongodb_backups" {
  bucket = local.backup_bucket_name

  # Lets "terraform destroy" delete the bucket even when it still holds
  # backups. In a real company you would keep this false for production.
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "mongodb_backups" {
  bucket = aws_s3_bucket.mongodb_backups.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "mongodb_backups" {
  bucket = aws_s3_bucket.mongodb_backups.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Backups older than 14 days are deleted automatically
resource "aws_s3_bucket_lifecycle_configuration" "mongodb_backups" {
  bucket = aws_s3_bucket.mongodb_backups.id

  rule {
    id     = "expire-old-backups"
    status = "Enabled"

    filter {}

    expiration {
      days = 14
    }
  }
}

resource "aws_iam_policy" "mongodb_backup" {
  name        = "${local.name}-mongodb-backup"
  description = "Write MongoDB backups to S3 and read them for a restore"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.mongodb_backups.arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:GetObject"]
        Resource = "${aws_s3_bucket.mongodb_backups.arn}/*"
      },
    ]
  })
}

module "mongodb_backup_irsa" {
  source  = "terraform-aws-modules/iam/aws//modules/iam-role-for-service-accounts-eks"
  version = "~> 5.60"

  role_name = "${local.name}-mongodb-backup"
  role_policy_arns = {
    backup = aws_iam_policy.mongodb_backup.arn
  }

  oidc_providers = {
    main = {
      provider_arn = module.eks.oidc_provider_arn
      # ServiceAccount "mongodb-backup" in prod and dev
      # (kubernetes/base/13-mongodb-backup.yaml)
      namespace_service_accounts = [
        "qbshop:mongodb-backup",
        "qbshop-dev:mongodb-backup",
      ]
    }
  }
}
