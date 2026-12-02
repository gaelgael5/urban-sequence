#!/usr/bin/env bash
# Déploiement de l'instance de dev/test de la démonstration
# urban-sequence — UNIQUE source de la logique de déploiement,
# conformément au STANDARD « Instance de dev/test : déploiement par
# script unique idempotent (dev-deploy.sh) » du workspace globals.
#
# Les shims (dev-deploy.sh à la racine) posent COMPOSE_FILE / APP_DIR
# puis délèguent ici. Écarts au standard, assumés pour cette stack
# minimale (une app sans état) et consignés ici :
#   - pas d'install.sh ni de CA : l'instance n'a aucune donnée ;
#   - pas de projet compose « annexes » : rien dont l'état ait de la
#     valeur ;
#   - pas de --resetdb / --delete-user : pas de base, pas de comptes ;
#   - la déclaration à l'annuaire du portail est best-effort : elle ne
#     s'exécute que si PORTAL_TOKEN (« <login>:<code TOTP> », outil MCP
#     totp_code) est posé dans l'environnement. Un code ne vit que 30 s,
#     moins qu'un build : on la rejoue seule avec --exposer-seulement.
#
# Usage : dev-deploy.sh [branche] [--exposer-seulement]

set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/demo/docker-compose.dev.yml}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/demo/.env}"
BRANCH="${URBAN_SEQUENCE_BRANCH:-main}"
EXPOSE_ONLY=0
for arg in "$@"; do
  case "${arg}" in
    --exposer-seulement) EXPOSE_ONLY=1 ;;
    -*) echo "argument inconnu : ${arg}" >&2; exit 2 ;;
    *) BRANCH="${arg}" ;;
  esac
done

cd "${APP_DIR}"

# --- 1. Repo : pull, et ré-exécution si le pull a changé le dépôt ---
if [ -d .git ] && [ "${URBAN_SEQUENCE_DEPLOY_REEXEC:-}" != "1" ]; then
  git fetch origin "${BRANCH}"
  git checkout "${BRANCH}"
  AVANT="$(git rev-parse HEAD)"
  git pull --ff-only origin "${BRANCH}"
  APRES="$(git rev-parse HEAD)"
  if [ "${AVANT}" != "${APRES}" ]; then
    echo "dépôt mis à jour (${AVANT:0:8} → ${APRES:0:8}) : ré-exécution"
    URBAN_SEQUENCE_DEPLOY_REEXEC=1 exec bash "${BASH_SOURCE[0]}" "$@"
  fi
fi

# --- 2. Complétion du .env (valeurs manquantes seulement, jamais
#        d'écrasement ; aucun secret nécessaire pour cette stack) ---
touch "${ENV_FILE}"
sed -i 's/\r$//' "${ENV_FILE}"
poser_si_absent() {
  grep -q "^${1}=" "${ENV_FILE}" || echo "${1}=${2}" >> "${ENV_FILE}"
}
poser_si_absent COMPOSE_PROJECT_NAME "urban-sequence-demo"
poser_si_absent URBAN_SEQUENCE_DEV_PORT "8322"
poser_si_absent EXPOSE_PORTAL_URL "https://dev.yoops.org"
poser_si_absent EXPOSE_WORKSPACE "urban-sequence"
set -a; . "${ENV_FILE}"; set +a

# --- 3. Build + up (stack applicative seulement) ---
# --exposer-seulement saute build/up mais garde le smoke : on ne
# publie jamais une stack qui ne répond pas.
if [ "${EXPOSE_ONLY}" != "1" ]; then
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" build
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d
fi

# --- 4. Smoke : /health doit répondre, sinon le déploiement a raté ---
URL="http://localhost:${URBAN_SEQUENCE_DEV_PORT}/health"
for essai in $(seq 1 30); do
  if curl -fsS "${URL}" > /dev/null 2>&1; then
    echo "smoke OK : ${URL}"
    SMOKE_OK=1
    break
  fi
  sleep 2
done
if [ "${SMOKE_OK:-}" != "1" ]; then
  echo "ÉCHEC : ${URL} ne répond pas — voir les logs :" >&2
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" logs --tail 50 >&2
  exit 1
fi

# --- 5. Déclaration à l'annuaire du portail (best-effort, après le
#        smoke). Voie TOTP (--me) : enregistrée sous le workspace de
#        l'appelant authentifié, jamais avec un jeton admin. Le portail
#        n'accepte en voie TOTP qu'une IP du mesh (100.64.0.0/10) ou
#        celle d'une machine qu'il connaît — l'IP LAN est refusée (422).
if [ -n "${PORTAL_TOKEN:-}" ]; then
  IPS="$(hostname -I 2>/dev/null)"
  IP="$(tr ' ' '\n' <<<"${IPS}" | grep -E '^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.' | head -1)"
  [ -n "${IP}" ] || IP="$(awk '{print $1}' <<<"${IPS}")"
  bash "${APP_DIR}/scripts/declarer-exposition.sh" --me \
    --portal "${EXPOSE_PORTAL_URL}" \
    --workspace "${EXPOSE_WORKSPACE}" \
    --service "${COMPOSE_PROJECT_NAME}" \
    --target-host "${IP}" \
    --target-port "${URBAN_SEQUENCE_DEV_PORT}" \
    --host "$(hostname)" || true
else
  echo "PORTAL_TOKEN absent : pas de déclaration à l'annuaire (relancer avec un code TOTP et --exposer-seulement)"
fi

echo "déploiement terminé : http://localhost:${URBAN_SEQUENCE_DEV_PORT}/"
