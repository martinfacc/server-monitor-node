#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if (( NODE_MAJOR < 20 || NODE_MAJOR >= 24 )); then
  echo "Se requiere Node.js 20 o 22 LTS; versión detectada: $(node --version)" >&2
  exit 1
fi
npm ci
npm run build
test -f .env || cp .env.example .env
echo "Instalado. Ajuste deploy/sentinel-node.service antes de copiarlo a systemd."
