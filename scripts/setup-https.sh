#!/usr/bin/env bash
# Native HTTPS for LAN voice (mic/camera require secure context).
set -euo pipefail

VM_IP="${1:?Usage: setup-https.sh <vm-ip>}"
TLS_DIR="/etc/guildchat/tls"
TRAEFIK_DIR="/etc/traefik"
TRAEFIK_DYNAMIC="${TRAEFIK_DIR}/dynamic"
TRAEFIK_VERSION="3.3.5"
REPO_TRAEFIK="/opt/guildchat/infrastructure/traefik"

if [[ ! -d "$REPO_TRAEFIK" ]]; then
  echo "Missing $REPO_TRAEFIK — sync the repo to /opt/guildchat first."
  exit 1
fi

install_traefik() {
  if command -v traefik >/dev/null 2>&1; then
    echo "Traefik already installed: $(traefik version 2>/dev/null | head -1 || traefik --version 2>/dev/null || echo ok)"
    return
  fi

  echo "==> Installing Traefik v${TRAEFIK_VERSION}"
  apt-get update -qq
  apt-get install -y curl tar
  tmp="$(mktemp -d)"
  curl -fsSL \
    "https://github.com/traefik/traefik/releases/download/v${TRAEFIK_VERSION}/traefik_v${TRAEFIK_VERSION}_linux_amd64.tar.gz" \
    | tar xz -C "$tmp"
  install -m 755 "$tmp/traefik" /usr/local/bin/traefik
  rm -rf "$tmp"
}

if systemctl is-enabled caddy >/dev/null 2>&1 || systemctl is-active caddy >/dev/null 2>&1; then
  echo "==> Disabling Caddy (replaced by Traefik)"
  systemctl disable --now caddy 2>/dev/null || true
fi

install_traefik

mkdir -p "$TLS_DIR" "$TRAEFIK_DYNAMIC"

if [[ ! -f "$TLS_DIR/cert.pem" ]]; then
  echo "==> Generating self-signed TLS certificate for ${VM_IP}"
  openssl req -x509 -newkey rsa:4096 \
    -keyout "$TLS_DIR/key.pem" \
    -out "$TLS_DIR/cert.pem" \
    -days 3650 -nodes \
    -subj "/CN=${VM_IP}" \
    -addext "subjectAltName=IP:${VM_IP},DNS:localhost"
  chmod 600 "$TLS_DIR/key.pem"
  chmod 644 "$TLS_DIR/cert.pem"
fi

echo "==> Installing Traefik config"
install -m 644 "$REPO_TRAEFIK/traefik.yml" "$TRAEFIK_DIR/traefik.yml"
install -m 644 "$REPO_TRAEFIK/dynamic/guildchat.yml" "$TRAEFIK_DYNAMIC/guildchat.yml"

cat > /etc/systemd/system/traefik.service <<'EOF'
[Unit]
Description=Traefik reverse proxy
After=network-online.target guildchat-web.service guildchat-gateway.service livekit.service
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/local/bin/traefik --configFile=/etc/traefik/traefik.yml
Restart=on-failure
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable traefik
systemctl restart traefik

if ! systemctl is-active --quiet traefik; then
  echo "Traefik failed to start. Logs:"
  journalctl -u traefik -n 30 --no-pager || true
  exit 1
fi

echo "HTTPS: https://${VM_IP}"
echo "Gateway WSS: wss://${VM_IP}/gateway"
echo "LiveKit WSS: wss://${VM_IP}:7443"
