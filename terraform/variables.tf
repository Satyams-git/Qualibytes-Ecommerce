variable "aws_region" {
  description = "AWS region where all resources are created"
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Environment name, used in tags (for example dev or prod)"
  type        = string
  default     = "dev"
}

variable "cluster_name" {
  description = "Name of the EKS cluster (also used for the VPC)"
  type        = string
  default     = "qualibytes-eks-cluster-1"
}

variable "kubernetes_version" {
  description = <<-EOT
    EKS Kubernetes version. Use a version in EKS *standard* support:
    versions in extended support cost several times more per hour.
    Check: aws eks describe-cluster-versions --query "clusterVersions[].[clusterVersion,versionStatus]"
  EOT
  type        = string
  default     = "1.35"
}

variable "admin_cidr" {
  description = <<-EOT
    Who can reach the Jenkins server on SSH (22) and the Jenkins UI (8080).
    The default, 0.0.0.0/0, means anyone on the internet: convenient for a
    short lab, but the Jenkins login page is then public. To lock it down,
    set your own public IP, for example "203.0.113.25/32"
    (find it with: curl -s https://checkip.amazonaws.com).
  EOT
  type        = string
  default     = "0.0.0.0/0"

  validation {
    condition     = can(cidrhost(var.admin_cidr, 0))
    error_message = "admin_cidr must be a valid CIDR, for example 0.0.0.0/0 or 203.0.113.25/32."
  }
}

variable "github_webhook_cidrs" {
  description = <<-EOT
    GitHub's webhook source addresses, so GitHub can reach Jenkins on port 8080.
    GitHub publishes the current list in the "hooks" field of https://api.github.com/meta
  EOT
  type = list(string)
  default = [
    "192.30.252.0/22",
    "185.199.108.0/22",
    "140.82.112.0/20",
    "143.55.64.0/20",
  ]
}

variable "jenkins_instance_type" {
  description = "EC2 instance type for the Jenkins server"
  type        = string
  default     = "t3.medium"
}

variable "node_instance_types" {
  description = "Instance types for the EKS worker nodes. Several types make Spot capacity easier to get."
  type        = list(string)
  default     = ["t3.large", "t3a.large"]
}

variable "ssh_public_key_path" {
  description = "Path to the SSH public key for the Jenkins server (created with ssh-keygen, see README)"
  type        = string
  default     = "qualibytes-key.pub"
}
