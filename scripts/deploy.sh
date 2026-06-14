#!/usr/bin/env bash
set -euo pipefail

HOST="${1:-guildchat}"
DEPLOY_MODE="${2:-dev}"
REMOTE_DIR="/opt/guildchat"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCAL_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ "$DEPLOY_MODE" != "dev" && "$DEPLOY_MODE" != "prod" ]]; then
  echo "Usage: deploy.sh [host] [dev|prod]" >&2
  echo "  dev  — next dev + tsx watch (fast UI/gateway changes, default)" >&2
  echo "  prod — production build + standalone server" >&2
  exit 1
fi

echo "==> Syncing project to ${HOST}:${REMOTE_DIR} (${DEPLOY_MODE} mode)"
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
  tar -C "$LOCAL_DIR" -czf - \
    --exclude node_modules \
    --exclude .git \
    --exclude .env \
    --exclude apps/web/.env.local \
    --exclude .next \
    --exclude apps/web/.next \
    --exclude apps/web/.turbo \
    --exclude .turbo \
    --exclude "*.log" \
    . | ssh "$HOST" "tar -xzf - -C '$REMOTE_DIR'"
fi

echo "==> Bootstrapping and starting on ${HOST} (${DEPLOY_MODE} mode)"
ssh "$HOST" "bash -s" "$REMOTE_DIR" "$DEPLOY_MODE" "$HOST" <<'REMOTE'
set -euo pipefail
REMOTE_DIR="$1"
DEPLOY_MODE="$2"
DEPLOY_HOST="$3"
cd "$REMOTE_DIR"
VM_IP="$(hostname -I | awk '{print $1}')"

find "${REMOTE_DIR}/scripts" -name '*.sh' -exec sed -i 's/\r$//' {} + 2>/dev/null || true

export DEBIAN_FRONTEND=noninteractive

need_node=false
if ! command -v node >/dev/null 2>&1; then
  need_node=true
else
  major="$(node -v | sed 's/^v//' | cut -d. -f1)"
  if [[ "$major" -lt 24 ]]; then need_node=true; fi
fi

if [[ "$need_node" == true ]]; then
  echo "==> Installing Node.js 24"
  apt-get update -qq
  apt-get install -y curl ca-certificates gnupg
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "==> Installing PostgreSQL"
  apt-get update -qq
  apt-get install -y postgresql postgresql-client
  systemctl enable --now postgresql
fi

corepack enable
corepack prepare pnpm@9.15.0 --activate

echo "==> Configuring PostgreSQL"
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='guildchat'" | grep -q 1 \
  || sudo -u postgres psql -c "CREATE USER guildchat WITH PASSWORD 'guildchat';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='guildchat'" | grep -q 1 \
  || sudo -u postgres psql -c "CREATE DATABASE guildchat OWNER guildchat;"
sudo -u postgres psql -c "ALTER USER guildchat WITH PASSWORD 'guildchat';"

if [[ -f .env ]]; then
  AUTH_SECRET="$(grep '^AUTH_SECRET=' .env | cut -d= -f2- || openssl rand -hex 32)"
  GATEWAY_JWT="$(grep '^GATEWAY_JWT_SECRET=' .env | cut -d= -f2- || openssl rand -hex 32)"
  DATA_ENCRYPTION_KEY="$(grep '^DATA_ENCRYPTION_KEY=' .env | cut -d= -f2- || openssl rand -base64 32)"
  E2E_VAULT_KEY="$(grep '^E2E_VAULT_KEY=' .env | cut -d= -f2- || openssl rand -base64 32)"
else
  AUTH_SECRET="$(openssl rand -hex 32)"
  GATEWAY_JWT="$(openssl rand -hex 32)"
  DATA_ENCRYPTION_KEY="$(openssl rand -base64 32)"
  E2E_VAULT_KEY="$(openssl rand -base64 32)"
fi

echo "==> Writing .env"
cat > .env <<EOF
AUTH_SECRET=${AUTH_SECRET}
DATA_ENCRYPTION_KEY=${DATA_ENCRYPTION_KEY}
E2E_VAULT_KEY=${E2E_VAULT_KEY}
NEXTAUTH_URL=https://${VM_IP}
ALLOWED_DEV_ORIGINS=https://${VM_IP}
DATABASE_URL=postgresql://guildchat:guildchat@localhost:5432/guildchat
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@admin.local
ADMIN_PASSWORD=admin
GATEWAY_PORT=4000
GATEWAY_HOST=127.0.0.1
GATEWAY_PUBLIC_URL=wss://${VM_IP}/gateway
GATEWAY_JWT_SECRET=${GATEWAY_JWT}
GATEWAY_INTERNAL_URL=http://127.0.0.1:4000/internal/publish
GATEWAY_INTERNAL_SECRET=${GATEWAY_JWT}
ARGON2_MEMORY_COST=65536
ARGON2_TIME_COST=3
ARGON2_PARALLELISM=4
LIVEKIT_URL=wss://${VM_IP}:7443
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
EOF

cp .env apps/web/.env.local
cp .env packages/db/.env

set -a
# shellcheck disable=SC1091
source .env
set +a

echo "==> Installing dependencies"
pnpm install --frozen-lockfile 2>/dev/null || pnpm install

echo "==> Copying RNNoise assets"
node scripts/copy-rnnoise-assets.mjs

echo "==> Database migrate + seed"
pnpm db:setup

echo "==> Regenerating Prisma client"
pnpm db:generate

if [[ "$DEPLOY_MODE" == "prod" ]]; then
  echo "==> Building (production)"
  pnpm build
  bash "${REMOTE_DIR}/scripts/sync-standalone-assets.sh" "${REMOTE_DIR}"
else
  echo "==> Skipping production build (dev mode — hot reload enabled)"
fi

PNPM_BIN="$(command -v pnpm)"
NODE_BIN="$(command -v node)"

if [[ "$DEPLOY_MODE" == "prod" ]]; then
  STANDALONE_DIR="${REMOTE_DIR}/apps/web/.next/standalone/apps/web"
  cat > /etc/systemd/system/guildchat-web.service <<EOF
[Unit]
Description=GuildChat Web (production)
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=${STANDALONE_DIR}
Environment=PORT=3000
Environment=HOSTNAME=127.0.0.1
Environment=NODE_ENV=production
EnvironmentFile=${REMOTE_DIR}/.env
ExecStart=${NODE_BIN} server.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/guildchat-gateway.service <<EOF
[Unit]
Description=GuildChat Gateway (production)
After=network.target

[Service]
Type=simple
WorkingDirectory=${REMOTE_DIR}
Environment=NODE_ENV=production
EnvironmentFile=${REMOTE_DIR}/.env
ExecStart=${PNPM_BIN} --filter @repo/gateway start
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
else
  cat > /etc/systemd/system/guildchat-web.service <<EOF
[Unit]
Description=GuildChat Web (dev — hot reload)
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=${REMOTE_DIR}
Environment=PORT=3000
Environment=HOSTNAME=127.0.0.1
Environment=NODE_ENV=development
EnvironmentFile=${REMOTE_DIR}/.env
ExecStart=${PNPM_BIN} --filter @repo/web exec next dev --hostname 127.0.0.1 --port 3000
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/guildchat-gateway.service <<EOF
[Unit]
Description=GuildChat Gateway (dev — watch mode)
After=network.target

[Service]
Type=simple
WorkingDirectory=${REMOTE_DIR}
Environment=NODE_ENV=development
EnvironmentFile=${REMOTE_DIR}/.env
ExecStart=${PNPM_BIN} --filter @repo/gateway dev
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
fi

systemctl daemon-reload
systemctl enable guildchat-web guildchat-gateway
systemctl restart guildchat-web guildchat-gateway

if ! command -v livekit-server >/dev/null 2>&1; then
  echo "==> Installing LiveKit server (native)"
  curl -sSL https://get.livekit.io | bash
fi

cat > /etc/systemd/system/livekit.service <<'LKEOF'
[Unit]
Description=LiveKit Server (dev)
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/livekit-server --dev --bind 0.0.0.0
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
LKEOF

systemctl daemon-reload
systemctl enable livekit
systemctl restart livekit

bash "${REMOTE_DIR}/scripts/setup-https.sh" "${VM_IP}" || echo "warning: setup-https failed (run: sed -i 's/\r$//' ${REMOTE_DIR}/scripts/setup-https.sh && bash ${REMOTE_DIR}/scripts/setup-https.sh ${VM_IP})"

echo "==> Deploy complete (${DEPLOY_MODE} mode)"
echo "Web:      https://${VM_IP}"
echo "Gateway:  wss://${VM_IP}/gateway"
echo "LiveKit:  wss://${VM_IP}:7443"
echo "Admin:    admin@admin.local / admin"
if [[ "$DEPLOY_MODE" == "dev" ]]; then
  echo "Dev mode: edit locally, then run: bash scripts/sync.sh ${DEPLOY_HOST}"
else
  echo "Prod mode: run bash scripts/deploy.sh ${DEPLOY_HOST} prod after changes"
fi
echo "Note: accept the self-signed certificate in your browser once."
REMOTE

echo "Done."
