# Jenkins server: an Ubuntu 24.04 EC2 instance in a public subnet of the VPC.

data "aws_ami" "ubuntu" {
  owners      = ["099720109477"] # Canonical
  most_recent = true

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
  filter {
    name   = "state"
    values = ["available"]
  }
}

resource "aws_key_pair" "jenkins" {
  key_name   = "${local.name}-jenkins-key"
  public_key = file(var.ssh_public_key_path)
}

resource "aws_security_group" "jenkins" {
  name        = "${local.name}-jenkins-sg"
  description = "Jenkins server: SSH and UI for the admin, webhooks from GitHub"
  vpc_id      = module.vpc.vpc_id

  tags = {
    Name = "${local.name}-jenkins-sg"
  }
}

# SSH and the Jenkins UI are open to var.admin_cidr: everyone (0.0.0.0/0) by
# default for the lab. Set admin_cidr to your own IP to lock them down.
resource "aws_vpc_security_group_ingress_rule" "ssh_admin" {
  security_group_id = aws_security_group.jenkins.id
  description       = "SSH from admin"
  cidr_ipv4         = var.admin_cidr
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
}

resource "aws_vpc_security_group_ingress_rule" "jenkins_admin" {
  security_group_id = aws_security_group.jenkins.id
  description       = "Jenkins UI from admin"
  cidr_ipv4         = var.admin_cidr
  ip_protocol       = "tcp"
  from_port         = 8080
  to_port           = 8080
}

# GitHub must reach Jenkins to deliver push webhooks
resource "aws_vpc_security_group_ingress_rule" "jenkins_github" {
  for_each = toset(var.github_webhook_cidrs)

  security_group_id = aws_security_group.jenkins.id
  description       = "GitHub webhooks"
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 8080
  to_port           = 8080
}

resource "aws_vpc_security_group_egress_rule" "all_outbound" {
  security_group_id = aws_security_group.jenkins.id
  description       = "All outbound traffic (packages, Docker Hub, GitHub)"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_instance" "jenkins" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.jenkins_instance_type
  key_name               = aws_key_pair.jenkins.key_name
  subnet_id              = module.vpc.public_subnets[0]
  vpc_security_group_ids = [aws_security_group.jenkins.id]

  # Installs Java, Jenkins, Docker, Trivy, AWS CLI, Helm and kubectl on first boot
  user_data = file("${path.module}/install_tools.sh")

  # Require IMDSv2 for the instance metadata service (protects against
  # SSRF attacks that try to steal the instance's credentials)
  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_size = 30
    volume_type = "gp3"
    encrypted   = true
  }

  tags = {
    Name = "${local.name}-jenkins"
  }
}
