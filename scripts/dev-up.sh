#!/usr/bin/env bash
# Lance (ou relance) tout l'environnement de développement TIP.
#
#   scripts/dev-up.sh                  # services + ONLYOFFICE + frontend
#   scripts/dev-up.sh --no-onlyoffice  # sans l'éditeur de documents (plus léger)
#   scripts/dev-up.sh --build          # reconstruit les images (après un changement de requirements)
#   scripts/dev-up.sh --stop           # arrête tout
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.lite.yml)
SERVICES=(postgres redis minio identity events catalog docgen docgen-worker)
WITH_OO=1
BUILD=()

for arg in "$@"; do
  case "$arg" in
    --no-onlyoffice) WITH_OO=0 ;;
    --build) BUILD=(--build) ;;
    --stop)
      "${COMPOSE[@]}" stop
      pkill -f "vite" 2>/dev/null || true
      echo "Environnement arrêté."
      exit 0 ;;
    *) echo "Option inconnue : $arg" >&2; exit 1 ;;
  esac
done

[ -f .env ] || { echo "Fichier .env absent : cp .env.example .env puis renseignez-le." >&2; exit 1; }
[ "$WITH_OO" = 1 ] && SERVICES+=(onlyoffice)

echo "▶ Démarrage des services : ${SERVICES[*]}"
"${COMPOSE[@]}" up -d "${BUILD[@]}" "${SERVICES[@]}"

echo "▶ Attente des services (santé)…"
for svc in identity events catalog docgen; do
  for _ in $(seq 1 60); do
    state=$("${COMPOSE[@]}" ps --format '{{.Health}}' "$svc" 2>/dev/null | head -1)
    [ "$state" = "healthy" ] && break
    sleep 2
  done
  echo "  $svc : ${state:-inconnu}"
done

if [ "$WITH_OO" = 1 ]; then
  echo "▶ ONLYOFFICE démarre (1 à 2 min la première fois) : http://localhost:${ONLYOFFICE_PORT:-9980}/healthcheck"
fi

if ! (echo > /dev/tcp/127.0.0.1/5173) 2>/dev/null; then
  echo "▶ Frontend (Vite) → http://localhost:5173"
  (cd frontend && [ -d node_modules ] || npm install)
  (cd frontend && nohup npm run dev > /tmp/tip-frontend.log 2>&1 &)
  sleep 4
else
  echo "▶ Frontend déjà lancé : http://localhost:5173"
fi

cat <<'MSG'

Prêt.
  Application : http://localhost:5173
  Comptes de test : docs/COMPTES_TEST.md  (ex. demo.admin / Admin#Demo2026)
  Journaux frontend : /tmp/tip-frontend.log   |   services : docker compose logs -f <service>
MSG
