#!/usr/bin/env bash
# Switch VM reverse proxy from Caddy to Traefik (or refresh Traefik config).
# Usage: bash scripts/migrate-to-traefik.sh [vm-ip]
# Default IP: first address from `hostname -I`.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
VM_IP="${1:-$(hostname -I | awk '{print $1}')}"

if [[ -z "$VM_IP" ]]; then
  echo "Could not detect VM IP. Pass it explicitly: bash scripts/migrate-to-traefik.sh 192.168.1.41"
  exit 1
fi

bash "$REPO_ROOT/scripts/setup-https.sh" "$VM_IP"

echo ""
echo "==> Verifying Traefik"
systemctl is-active --quiet traefik
curl -kfsS "https://${VM_IP}/api/health" >/dev/null && echo "Web health: OK" || echo "Web health: check guildchat-web service"
curl -kfsS "http://127.0.0.1:4000/health" >/dev/null && echo "Gateway health: OK" || echo "Gateway health: check guildchat-gateway service"

if systemctl is-active --quiet caddy 2>/dev/null; then
  echo "WARNING: Caddy is still active — run: sudo systemctl disable --now caddy"
  exit 1
fi

echo ""
echo "Migration complete."
echo "  App:     https://${VM_IP}"
echo "  Gateway: wss://${VM_IP}/gateway"
echo "  LiveKit: wss://${VM_IP}:7443"
