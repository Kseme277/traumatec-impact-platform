#!/usr/bin/env bash
# Lance (ou relance) tout l'environnement de développement TIP.
#
#   scripts/dev-up.sh                  # services + ONLYOFFICE + frontend
#   scripts/dev-up.sh --no-onlyoffice  # sans l'éditeur de documents (plus léger)
#   scripts/dev-up.sh --build          # reconstruit les images (après un changement de requirements)
#   scripts/dev-up.sh --tunnel         # + tunnel HTTPS public (cloudflared) pour scanner avec un téléphone
#   scripts/dev-up.sh --stop           # arrête tout (tunnel compris)
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.lite.yml)
SERVICES=(postgres redis minio identity events catalog docgen docgen-worker)
WITH_OO=1
TUNNEL=0
BUILD=()

for arg in "$@"; do
  case "$arg" in
    --no-onlyoffice) WITH_OO=0 ;;
    --build) BUILD=(--build) ;;
    --tunnel) TUNNEL=1 ;;
    --stop)
      "${COMPOSE[@]}" stop
      pkill -f "vite" 2>/dev/null || true
      pkill -f "cloudflared tunnel" 2>/dev/null || true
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

start_vite() {
  echo "▶ Frontend (Vite) → http://localhost:5173"
  (cd frontend && [ -d node_modules ] || npm install)
  (cd frontend && nohup npm run dev > /tmp/tip-frontend.log 2>&1 &)
  sleep 4
}

if [ "$TUNNEL" = 1 ]; then
  # Vite doit être relancé pour prendre en compte allowedHosts (adresses de tunnel).
  pkill -f "vite" 2>/dev/null || true
  sleep 1
  start_vite
elif ! (echo > /dev/tcp/127.0.0.1/5173) 2>/dev/null; then
  start_vite
else
  echo "▶ Frontend déjà lancé : http://localhost:5173"
fi

LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
TUNNEL_URL=""
if [ "$TUNNEL" = 1 ]; then
  CF=$(command -v cloudflared || echo "$HOME/.local/bin/cloudflared")
  [ -x "$CF" ] || { echo "cloudflared introuvable (voir docs/GUIDE_BADGES_ET_PRESENCE.md, « Tester le scan en réseau local »)." >&2; exit 1; }
  pkill -f "cloudflared tunnel" 2>/dev/null || true
  echo "▶ Tunnel HTTPS (cloudflared)…"
  nohup "$CF" tunnel --url http://localhost:5173 > /tmp/tip-tunnel.log 2>&1 &
  for _ in $(seq 1 30); do
    TUNNEL_URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /tmp/tip-tunnel.log 2>/dev/null | head -1 || true)
    [ -n "$TUNNEL_URL" ] && break
    sleep 1
  done
fi

cat <<MSG

Prêt.
  Application : http://localhost:5173
  Réseau local : http://${LAN_IP:-<ip>}:5173   (LAN_HOST=${LAN_IP:-<ip>} dans .env ; la caméra du téléphone exige HTTPS → --tunnel)
$([ -n "$TUNNEL_URL" ] && printf '  Tunnel HTTPS : %s/presence/<id-événement>   (connexion e-mail + mot de passe, pas Google ; arrêt : scripts/dev-up.sh --stop)\n' "$TUNNEL_URL")
  Comptes de test : docs/COMPTES_TEST.md  (ex. demo.admin / Admin#Demo2026)
  Journaux frontend : /tmp/tip-frontend.log   |   tunnel : /tmp/tip-tunnel.log   |   services : docker compose logs -f <service>
MSG
