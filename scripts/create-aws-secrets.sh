#!/usr/bin/env bash
# =============================================================
# Creates the application secrets in AWS Secrets Manager.
# External Secrets Operator copies them into the cluster
# (kubernetes/base/05-external-secret.yaml and
#  monitoring/k8s/slack-alerts.yaml).
#
#   ./scripts/create-aws-secrets.sh dev          # qbshop/dev
#   ./scripts/create-aws-secrets.sh prod         # qbshop/prod
#   ./scripts/create-aws-secrets.sh monitoring   # qbshop/monitoring (Slack)
#
# dev / prod: random passwords are generated for you. If the old
# "qbshop-secrets" Secret already exists in the cluster (made by the
# previous version of this project), its values are copied instead, so
# the MongoDB password keeps matching the data that is already on disk.
#
# monitoring: asks for your Slack incoming-webhook URL.
#
# Safe to run again: if the AWS secret exists, nothing is changed.
# Read a value later:
#   aws secretsmanager get-secret-value --secret-id qbshop/prod \
#     --query SecretString --output text
# =============================================================
set -euo pipefail

ENVIRONMENT="${1:-}"
REGION="${AWS_REGION:-ap-south-1}"

case "$ENVIRONMENT" in
  dev)        NAMESPACE="qbshop-dev" ;;
  prod)       NAMESPACE="qbshop" ;;
  monitoring) NAMESPACE="" ;;
  *)
    echo "Usage: $0 dev|prod|monitoring" >&2
    exit 1
    ;;
esac

SECRET_ID="qbshop/${ENVIRONMENT}"

if aws secretsmanager describe-secret --secret-id "$SECRET_ID" --region "$REGION" >/dev/null 2>&1; then
  echo "AWS secret $SECRET_ID already exists. Nothing to do."
  exit 0
fi

if [ "$ENVIRONMENT" = "monitoring" ]; then
  echo "Create an incoming webhook in Slack (README step 10.5) and paste its URL."
  read -r -s -p "Slack webhook URL: " SLACK_URL
  echo
  case "$SLACK_URL" in
    https://hooks.slack.com/*) ;;
    *) echo "That does not look like a Slack webhook URL (https://hooks.slack.com/...)." >&2; exit 1 ;;
  esac
  SECRET_JSON="$(printf '{"SLACK_WEBHOOK_URL":"%s"}' "$SLACK_URL")"
else
  read_old_key() {
    kubectl -n "$NAMESPACE" get secret qbshop-secrets -o jsonpath="{.data.$1}" | base64 -d
  }

  if command -v kubectl >/dev/null 2>&1 &&
     kubectl -n "$NAMESPACE" get secret qbshop-secrets >/dev/null 2>&1; then
    echo "Found the existing qbshop-secrets Secret in $NAMESPACE - copying its values."
    MONGO_USER="$(read_old_key MONGO_ROOT_USERNAME)"
    MONGO_PASSWORD="$(read_old_key MONGO_ROOT_PASSWORD)"
    MONGODB_URI="$(read_old_key MONGODB_URI)"
    JWT_SECRET="$(read_old_key JWT_SECRET)"
  else
    MONGO_USER="admin"
    # hex output keeps the values safe to use inside a MongoDB URI and JSON
    MONGO_PASSWORD="$(openssl rand -hex 16)"
    JWT_SECRET="$(openssl rand -hex 32)"
    MONGODB_URI="mongodb://${MONGO_USER}:${MONGO_PASSWORD}@mongodb-service:27017/easyshop?authSource=admin"
  fi

  SECRET_JSON="$(printf '{"MONGO_ROOT_USERNAME":"%s","MONGO_ROOT_PASSWORD":"%s","MONGODB_URI":"%s","JWT_SECRET":"%s"}' \
    "$MONGO_USER" "$MONGO_PASSWORD" "$MONGODB_URI" "$JWT_SECRET")"
fi

aws secretsmanager create-secret \
  --name "$SECRET_ID" \
  --description "QualiBytesShop ${ENVIRONMENT} secrets (read by External Secrets Operator)" \
  --secret-string "$SECRET_JSON" \
  --region "$REGION" \
  --query ARN --output text

echo "AWS secret $SECRET_ID created."
