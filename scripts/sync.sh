#!/usr/bin/env bash
# Push code to the VM only (no build). Use while dev services are running.
set -euo pipefail

HOST="${1:-guildchat}"
REMOTE_DIR="/opt/guildchat"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCAL_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "==> Syncing to ${HOST}:${REMOTE_DIR}"
ssh "$HOST" "mkdir -p '$REMOTE_DIR'"

if command -v rsync >/dev/null 2>&1; then
  rsync -avz --delete \
    --exclude node_modules \
    --exclude .git \
    --exclude .env \
    --exclude apps/web/.env.local \
    --exclude .next \
    --exclude apps/web/.next \
    --exclude apps/web/.turbo \
    --exclude .turbo \
    --exclude "*.log" \
    -e ssh \
    "$LOCAL_DIR/" "$HOST:$REMOTE_DIR/"
else
  echo "rsync not found — using tar over SSH"
  tar -C "$LOCAL_DIR" \
    --exclude=node_modules \
    --exclude=.git \
    --exclude=.env \
    --exclude=apps/web/.env.local \
    --exclude=.next \
    --exclude=apps/web/.next \
    --exclude=apps/web/.turbo \
    --exclude=.turbo \
    --exclude='*.log' \
    -czf - . | ssh "$HOST" "cd '$REMOTE_DIR' && tar -xzf -"
fi

ssh "$HOST" "find '${REMOTE_DIR}/scripts' -name '*.sh' -exec sed -i 's/\\r\$//' {} + 2>/dev/null || true"

echo "==> Regenerating Prisma client, migrating, and restarting services"
ssh "$HOST" "bash -s" "$REMOTE_DIR" <<'REMOTE'
set -euo pipefail
cd "$1"
corepack enable 2>/dev/null || true
pnpm db:generate
pnpm db:migrate
node scripts/copy-livekit-e2ee.mjs 2>/dev/null || true
systemctl restart guildchat-web guildchat-gateway
REMOTE

echo "Done. Database migrated and services restarted."
