#!/usr/bin/env bash
# =============================================================
# Creates the "qbshop-secrets" Secret in the qbshop namespace.
#
# Secrets are created directly in the cluster instead of being stored in
# Git. Run this ONCE, before the first Argo CD sync:
#
#   ./scripts/create-k8s-secrets.sh
#
# Random values are generated for you. To see them later:
#   kubectl -n qbshop get secret qbshop-secrets -o jsonpath='{.data.JWT_SECRET}' | base64 -d
#
# Next step for learning: manage this with External Secrets Operator +
# AWS Secrets Manager, or with Sealed Secrets.
# =============================================================
set -euo pipefail

NAMESPACE="qbshop"
SECRET_NAME="qbshop-secrets"
MONGO_USER="admin"

if kubectl -n "$NAMESPACE" get secret "$SECRET_NAME" >/dev/null 2>&1; then
  echo "Secret $SECRET_NAME already exists in namespace $NAMESPACE. Nothing to do."
  echo "Delete it first if you really want new values (the MongoDB password"
  echo "only applies to a NEW, empty database volume)."
  exit 0
fi

# hex output keeps the values safe to use inside a MongoDB URI
MONGO_PASSWORD="$(openssl rand -hex 16)"
JWT_SECRET="$(openssl rand -hex 32)"
MONGODB_URI="mongodb://${MONGO_USER}:${MONGO_PASSWORD}@mongodb-service:27017/easyshop?authSource=admin"

# The namespace must exist before the Secret can be created in it
kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -

kubectl -n "$NAMESPACE" create secret generic "$SECRET_NAME" \
  --from-literal=MONGO_ROOT_USERNAME="$MONGO_USER" \
  --from-literal=MONGO_ROOT_PASSWORD="$MONGO_PASSWORD" \
  --from-literal=MONGODB_URI="$MONGODB_URI" \
  --from-literal=JWT_SECRET="$JWT_SECRET"

echo "Secret $SECRET_NAME created in namespace $NAMESPACE."
