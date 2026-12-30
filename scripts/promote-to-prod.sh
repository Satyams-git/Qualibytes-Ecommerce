#!/usr/bin/env bash
# =============================================================
# Promotes the image tag that is running in DEV to PROD.
#
#   ./scripts/promote-to-prod.sh          # the tag currently in dev
#   ./scripts/promote-to-prod.sh 42       # a specific build number
#
# What it does:
#   1. reads the tag from kubernetes/overlays/dev/image-tags.yaml
#   2. writes it into kubernetes/overlays/prod/image-tags.yaml
#   3. commits on a new branch "release/prod-<tag>" and pushes it
#   4. prints the link to open the pull request
#
# After the pull request is reviewed, its checks pass and it is merged,
# Argo CD deploys the new tag to prod. The commit message contains
# "[ci skip]", so Jenkins does not build again for this merge.
#
# Rollback: run this script with the previous tag, or revert the merged
# pull request in GitHub.
# =============================================================
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

DEV_FILE="kubernetes/overlays/dev/image-tags.yaml"
PROD_FILE="kubernetes/overlays/prod/image-tags.yaml"

git checkout main
git pull --ff-only origin main

current_tag() {
  grep -oE 'qbshop-app:[^"[:space:]]+' "$1" | head -1 | cut -d: -f2
}

TAG="${1:-$(current_tag "$DEV_FILE")}"
PROD_TAG="$(current_tag "$PROD_FILE")"

if [ "$TAG" = "$PROD_TAG" ]; then
  echo "Prod already runs tag $TAG. Nothing to promote."
  exit 0
fi

echo "Promoting image tag $TAG to prod (prod runs $PROD_TAG now)"

BRANCH="release/prod-${TAG}"
git switch -c "$BRANCH"

sed -i -E "s#(image:[[:space:]]*[^[:space:]]+/qbshop-(app|migration)):[^[:space:]]+#\\1:${TAG}#" "$PROD_FILE"
git diff -- "$PROD_FILE"

git add "$PROD_FILE"
git commit -m "release: promote image tag ${TAG} to prod [ci skip]"
git push -u origin "$BRANCH"

REPO_URL="$(git remote get-url origin | sed -E 's#\.git$##; s#^git@github.com:#https://github.com/#')"
echo
echo "Branch pushed. Open the pull request and merge it after the checks pass:"
echo "  ${REPO_URL}/compare/main...${BRANCH}?expand=1"
echo "Keep \"[ci skip]\" in the pull request title."

git switch main
