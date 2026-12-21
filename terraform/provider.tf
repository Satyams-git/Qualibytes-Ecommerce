terraform {
  # 1.10+ is needed for S3 state locking without DynamoDB (see backend.tf)
  required_version = ">= 1.10.0, < 2.0.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.95"
    }
  }
}

provider "aws" {
  region = var.aws_region

  # Every resource that supports tags gets these, which makes cost
  # tracking and cleanup in the AWS console much easier.
  default_tags {
    tags = local.tags
  }
}

locals {
  name = var.cluster_name

  vpc_cidr        = "10.0.0.0/16"
  azs             = ["${var.aws_region}a", "${var.aws_region}b"]
  public_subnets  = ["10.0.1.0/24", "10.0.2.0/24"]
  private_subnets = ["10.0.3.0/24", "10.0.4.0/24"]
  intra_subnets   = ["10.0.5.0/24", "10.0.6.0/24"]

  tags = {
    Project     = "qualibytes-shop"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}
