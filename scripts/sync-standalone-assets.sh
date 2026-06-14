#!/usr/bin/env bash
set -euo pipefail
ROOT="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
WEB_DIR="${ROOT}/apps/web"
STANDALONE_DIR="${WEB_DIR}/.next/standalone/apps/web"
STATIC_SRC="${WEB_DIR}/.next/static"
PUBLIC_SRC="${WEB_DIR}/public"

if [[ ! -d "${STANDALONE_DIR}" ]]; then
  echo "error: standalone output missing at ${STANDALONE_DIR} — run pnpm build first" >&2
  exit 1
fi

if [[ ! -d "${STATIC_SRC}" ]]; then
  echo "error: Next static output missing at ${STATIC_SRC} — run pnpm build first" >&2
  exit 1
fi

mkdir -p "${STANDALONE_DIR}/.next"
rm -rf "${STANDALONE_DIR}/.next/static"
cp -r "${STATIC_SRC}" "${STANDALONE_DIR}/.next/static"

if [[ -d "${PUBLIC_SRC}" ]]; then
  rm -rf "${STANDALONE_DIR}/public"
  cp -r "${PUBLIC_SRC}" "${STANDALONE_DIR}/public"
fi

if [[ -f "${ROOT}/.env" ]]; then
  cp "${ROOT}/.env" "${STANDALONE_DIR}/.env.local"
fi

echo "Synced standalone assets to ${STANDALONE_DIR}"
