#!/usr/bin/env bash
# Shim de déploiement dev/test (standard globals) : pose le compose
# de dev et le répertoire de l'application, puis délègue au script
# unique scripts/deploy-demo.sh. Aucune logique ici.

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export APP_DIR
export COMPOSE_FILE="${APP_DIR}/demo/docker-compose.dev.yml"

exec bash "${APP_DIR}/scripts/deploy-demo.sh" "$@"
