#!/bin/bash
# Deploy the Tripwire web app at a commit. Run every 2 min by tripwire-deploy.timer (installed as /opt/tripwire/bin/deploy.sh):
#   deploy.sh            deploy origin main if it moved since the deployed commit (skips a commit that failed)
#   deploy.sh <ref>      deploy that commit now (also for rollback)
# Steps: fetch mirror -> export the commit -> build image (npm ci, typecheck, vite build) -> compose up -> wait healthy
# -> on failure go back to the previous commit. Docs: docs/deploy.md.
set -euo pipefail
K=${TRIPWIRE_HOME:-/opt/tripwire}
export TRIPWIRE_HOME=$K
exec 9>"$K/deploy.lock"
flock -n 9 || exit 0
log() { echo "[deploy $(date -u +%FT%TZ)] $*"; }

git -C "$K/repo.git" fetch -q --prune
TARGET=$(git -C "$K/repo.git" rev-parse "${1:-main}^{commit}")
CURRENT=$(cat "$K/DEPLOYED" 2>/dev/null || true)
if [ -z "${1:-}" ]; then
    [ "$TARGET" = "$CURRENT" ] && exit 0
    [ "$TARGET" = "$(cat "$K/FAILED" 2>/dev/null || true)" ] && exit 0
fi
log "deploying ${TARGET:0:7} (current ${CURRENT:0:7})"

REL="$K/releases/$TARGET"
rm -rf "$REL" && mkdir -p "$REL"
git -C "$K/repo.git" archive "$TARGET" | tar -x -C "$REL"
compose() { TRIPWIRE_SHA=$1 docker compose -p tripwire -f "$K/releases/$1/deploy/docker-compose.yml" "${@:2}"; }

if ! compose "$TARGET" build -q web; then
    log "build failed; staying on ${CURRENT:0:7}"
    echo "$TARGET" > "$K/FAILED"
    exit 1
fi

compose "$TARGET" up -d --remove-orphans
status=none
for _ in $(seq 1 30); do
    status=$(docker inspect -f '{{.State.Health.Status}}' tripwire-web-1 2>/dev/null || echo none)
    [ "$status" = healthy ] && break
    sleep 2
done
if [ "$status" != healthy ]; then
    log "${TARGET:0:7} is $status; rolling back to ${CURRENT:0:7}"
    echo "$TARGET" > "$K/FAILED"
    [ -n "$CURRENT" ] && compose "$CURRENT" up -d --remove-orphans
    exit 1
fi

echo "$TARGET" > "$K/DEPLOYED"
rm -f "$K/FAILED"
install -m 755 "$REL/deploy/deploy.sh" "$K/bin/deploy.sh"   # the deploy script updates itself
install -m 755 "$REL/deploy/set-netpie-keys.sh" "$K/bin/set-netpie-keys.sh"
ls -1dt "$K"/releases/* | tail -n +4 | xargs -r rm -rf
docker image ls --format '{{.Repository}}:{{.Tag}}' tripwire-web | grep -v ":$TARGET$" | grep -v ":${CURRENT:-none}$" | xargs -r docker rmi -f >/dev/null 2>&1 || true
docker builder prune -f --filter until=72h >/dev/null 2>&1 || true
log "deployed ${TARGET:0:7}"
