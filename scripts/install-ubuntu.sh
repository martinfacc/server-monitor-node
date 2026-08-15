#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"
npm ci
npm run build
test -f .env || cp .env.example .env
echo "Instalado. Ajuste deploy/sentinel-node.service antes de copiarlo a systemd."

