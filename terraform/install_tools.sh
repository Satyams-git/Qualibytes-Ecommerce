#!/bin/bash
# =============================================================
# QualiBytesShop - Jenkins server bootstrap (EC2 user_data)
#
# Installs: Java 21, Jenkins (LTS), Docker, Trivy, AWS CLI, Helm, kubectl
# OS:       Ubuntu 24.04 LTS
#
# user_data runs once, as root, on the first boot. Its output is in
#   /var/log/cloud-init-output.log
# Check it there if a tool is missing after the instance starts.
# =============================================================

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# --- System update ---
apt-get update -y
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg fontconfig

# --- Java 21 (current Jenkins LTS releases require Java 21) ---
apt-get install -y openjdk-21-jre

# --- Jenkins (LTS line) ---
# Jenkins rotated its package signing key in December 2025. This is the
# current key from the official instructions at https://pkg.jenkins.io/debian-stable/
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key \
  -o /usr/share/keyrings/jenkins-keyring.asc
echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" \
  > /etc/apt/sources.list.d/jenkins.list
apt-get update -y
apt-get install -y jenkins
systemctl enable --now jenkins

# --- Docker ---
apt-get install -y docker.io
systemctl enable --now docker

# Let the "ubuntu" login user and the "jenkins" service user run docker.
# (Never "chmod 666 /var/run/docker.sock": that gives EVERY user on the
# machine root-level access through Docker.)
usermod -aG docker ubuntu
usermod -aG docker jenkins
systemctl restart jenkins

# --- Trivy (container and filesystem security scanner) ---
curl -fsSL https://aquasecurity.github.io/trivy-repo/deb/public.key \
  | gpg --dearmor -o /usr/share/keyrings/trivy-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/trivy-keyring.gpg] https://aquasecurity.github.io/trivy-repo/deb $(lsb_release -sc) main" \
  > /etc/apt/sources.list.d/trivy.list
apt-get update -y
apt-get install -y trivy

# --- AWS CLI, Helm, kubectl ---
snap install aws-cli --classic
snap install helm --classic
snap install kubectl --classic

# --- Summary (visible in /var/log/cloud-init-output.log) ---
echo "========================================="
echo " Installation complete"
echo "========================================="
echo "Java:    $(java -version 2>&1 | head -1)"
echo "Jenkins: $(dpkg-query -W -f='${Version}' jenkins)"
echo "Docker:  $(docker --version)"
echo "Trivy:   $(trivy --version 2>&1 | head -1)"
echo "AWS CLI: $(/snap/bin/aws --version 2>&1)"
echo "Helm:    $(/snap/bin/helm version --short 2>&1)"
echo "kubectl: $(/snap/bin/kubectl version --client 2>&1 | head -1)"
echo "========================================="
