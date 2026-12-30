#!/usr/bin/env bash
# =============================================================
# Restores a MongoDB backup from S3 into dev or prod.
#
#   ./scripts/restore-mongodb.sh dev                     # latest dev backup
#   ./scripts/restore-mongodb.sh prod                    # latest prod backup
#   ./scripts/restore-mongodb.sh dev qbshop-dev/qbshop-2026-12-30-2030.archive.gz
#
# The restore REPLACES the current data (mongorestore --drop). Practise
# it in dev first.
#
# Needs: kubectl pointing at the cluster, and the AWS CLI with access to
# the backup bucket (to find the latest file).
# =============================================================
set -euo pipefail

ENVIRONMENT="${1:-}"
KEY="${2:-}"

case "$ENVIRONMENT" in
  dev)  NAMESPACE="qbshop-dev" ;;
  prod) NAMESPACE="qbshop" ;;
  *)    echo "Usage: $0 dev|prod [s3-key]" >&2; exit 1 ;;
esac

cd "$(git rev-parse --show-toplevel)"

BUCKET="$(kubectl -n "$NAMESPACE" get configmap backup-config -o jsonpath='{.data.BACKUP_BUCKET}')"

if [ -z "$KEY" ]; then
  KEY="$(aws s3 ls "s3://${BUCKET}/${NAMESPACE}/" | sort | tail -1 | awk '{print $4}')"
  [ -n "$KEY" ] || { echo "No backups found in s3://${BUCKET}/${NAMESPACE}/" >&2; exit 1; }
  KEY="${NAMESPACE}/${KEY}"
fi

echo "Restoring s3://${BUCKET}/${KEY} into namespace ${NAMESPACE}"
read -r -p "This replaces the current data. Type 'yes' to continue: " ANSWER
[ "$ANSWER" = "yes" ] || { echo "Cancelled."; exit 1; }

JOB="$(sed "s#BACKUP_KEY_PLACEHOLDER#${KEY}#" kubernetes/jobs/mongodb-restore-job.yaml \
  | kubectl -n "$NAMESPACE" create -f - -o name)"

echo "Created $JOB - waiting for it to finish (up to 10 minutes)..."
if kubectl -n "$NAMESPACE" wait --for=condition=complete "$JOB" --timeout=600s; then
  kubectl -n "$NAMESPACE" logs "$JOB" -c restore
  echo "Restore complete."
else
  echo "Restore did not complete. Logs:" >&2
  kubectl -n "$NAMESPACE" logs "$JOB" --all-containers >&2 || true
  exit 1
fi
