output "region" {
  description = "AWS region"
  value       = var.aws_region
}

output "vpc_id" {
  description = "ID of the VPC"
  value       = module.vpc.vpc_id
}

output "eks_cluster_name" {
  description = "EKS cluster name"
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS API endpoint"
  value       = module.eks.cluster_endpoint
}

output "configure_kubectl" {
  description = "Run this to point kubectl at the new cluster"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}

output "jenkins_public_ip" {
  description = "Public IP of the Jenkins server"
  value       = aws_instance.jenkins.public_ip
}

output "jenkins_url" {
  description = "Jenkins web UI"
  value       = "http://${aws_instance.jenkins.public_ip}:8080"
}

output "ssh_to_jenkins" {
  description = "SSH command for the Jenkins server"
  value       = "ssh -i qualibytes-key ubuntu@${aws_instance.jenkins.public_ip}"
}

output "external_secrets_role_arn" {
  description = "IAM role for External Secrets Operator (README step 6)"
  value       = module.external_secrets_irsa.iam_role_arn
}

output "mongodb_backup_bucket" {
  description = "S3 bucket for MongoDB backups (kubernetes/base/13-mongodb-backup.yaml)"
  value       = aws_s3_bucket.mongodb_backups.bucket
}

output "mongodb_backup_role_arn" {
  description = "IAM role for the MongoDB backup ServiceAccount (kubernetes/base/13-mongodb-backup.yaml)"
  value       = module.mongodb_backup_irsa.iam_role_arn
}
