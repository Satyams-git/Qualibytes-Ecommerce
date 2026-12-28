#!/usr/bin/env bash
# =============================================================
# Creates the Grafana admin Secret in the "monitoring" namespace.
#
# The password is random and is never stored in Git. The script is
# safe to run again: if the Secret exists, it does nothing.
#
#   ./scripts/create-grafana-secret.sh
#
# Read the password later with:
#   kubectl -n monitoring get secret grafana-admin \
#     -o jsonpath='{.data.admin-password}' | base64 -d; echo
# =============================================================
set -euo pipefail

NAMESPACE="monitoring"
SECRET_NAME="grafana-admin"

if kubectl -n "$NAMESPACE" get secret "$SECRET_NAME" >/dev/null 2>&1; then
  echo "Secret $SECRET_NAME already exists in namespace $NAMESPACE. Nothing to do."
  exit 0
fi

ADMIN_PASSWORD="$(openssl rand -hex 16)"

kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -

kubectl -n "$NAMESPACE" create secret generic "$SECRET_NAME" \
  --from-literal=admin-user=admin \
  --from-literal=admin-password="$ADMIN_PASSWORD"

echo "Secret $SECRET_NAME created in namespace $NAMESPACE."
echo "Grafana user: admin"
echo "Grafana password: $ADMIN_PASSWORD"
