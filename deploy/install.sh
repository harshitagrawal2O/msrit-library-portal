#!/usr/bin/env bash
# One-shot installer for a fresh Ubuntu/Debian VM. Run as root (or with sudo) from the portal folder:
#
#   sudo MODE=http  PUBLIC_HOST=203.0.113.10 ADMIN_EMAIL=head@msrit.edu ADMIN_NAME="Chief Librarian" ./deploy/install.sh
#   sudo MODE=https PUBLIC_HOST=library.msrit.edu ADMIN_EMAIL=... ADMIN_NAME=... ./deploy/install.sh   (needs deploy/tls/fullchain.pem + privkey.pem)
#
# MODE=http is a trial on the college network or a public IP without a certificate (cookies are sent without the Secure flag).
# Optional: SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS SMTP_FROM, FILES_DIR, BACKUP_DIR.
# Safe to run again: existing secrets in deploy/.env are kept.
set -euo pipefail

MODE="${MODE:-http}"
: "${PUBLIC_HOST:?Set PUBLIC_HOST to the public IP or domain people will type}"
: "${ADMIN_EMAIL:?Set ADMIN_EMAIL for the first super admin}"
ADMIN_NAME="${ADMIN_NAME:-Chief Librarian}"
FILES_DIR="${FILES_DIR:-/srv/library/files}"
BACKUP_DIR="${BACKUP_DIR:-/srv/library/backups}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENVF="$ROOT/deploy/.env"
COMPOSE=(docker compose -f "$ROOT/deploy/docker-compose.yml" --env-file "$ENVF")

[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

echo "== 1/6 Docker"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null

echo "== 2/6 Folders"
mkdir -p "$FILES_DIR" "$BACKUP_DIR/db-dumps"
chown -R 1000:1000 "$FILES_DIR" 2>/dev/null || true

echo "== 3/6 Settings"
if [ ! -f "$ENVF" ]; then
  umask 077
  cat > "$ENVF" <<EOF
DB_PASSWORD=$(openssl rand -hex 24)
SESSION_SECRET=$(openssl rand -hex 32)
FILES_DIR=$FILES_DIR
BACKUP_DIR=$BACKUP_DIR
TLS_DIR=$ROOT/deploy/tls
EOF
fi
set_kv() { grep -q "^$1=" "$ENVF" && sed -i "s|^$1=.*|$1=$2|" "$ENVF" || echo "$1=$2" >> "$ENVF"; }
if [ "$MODE" = https ]; then
  set_kv APP_URL "https://$PUBLIC_HOST"; set_kv INSECURE_COOKIES 0
  [ -f "$ROOT/deploy/tls/fullchain.pem" ] || { echo "MODE=https needs deploy/tls/fullchain.pem and privkey.pem"; exit 1; }
  sed -i "s/server_name library.example.edu;/server_name $PUBLIC_HOST;/" "$ROOT/deploy/nginx.conf"
else
  set_kv APP_URL "http://$PUBLIC_HOST"; set_kv INSECURE_COOKIES 1
  cp -n "$ROOT/deploy/nginx.conf" "$ROOT/deploy/nginx.https.conf" 2>/dev/null || true
  cp "$ROOT/deploy/nginx.http.conf" "$ROOT/deploy/nginx.conf"
fi
for k in SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS SMTP_FROM SITE_ACCESS_CODE; do [ -n "${!k:-}" ] && set_kv "$k" "${!k}"; done
mkdir -p "$ROOT/deploy/tls"

echo "== 4/6 Build and start (first build takes several minutes; ClamAV downloads its virus database)"
"${COMPOSE[@]}" up -d --build

echo "== 5/6 Database tables"
"${COMPOSE[@]}" run --rm app npm run db:migrate

echo "== 5b Public site content (pages, documents, departments; no demo accounts)"
"${COMPOSE[@]}" run --rm app npm run db:seed-public

echo "== 6/6 First super admin"
ADMIN_OUT="$("${COMPOSE[@]}" run --rm -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_NAME="$ADMIN_NAME" app npm run admin:create 2>&1 || true)"
echo "$ADMIN_OUT" | tail -8

# daily backup (restic schedule is in deploy/backup.sh; see docs/RESTORE.md)
echo
echo "Waiting for the app..."
for i in $(seq 1 40); do
  if [ "$(curl -s -o /dev/null -w %{http_code} http://127.0.0.1/ || true)" != "000" ]; then echo "Portal is up: $(grep ^APP_URL= "$ENVF" | cut -d= -f2-)"; break; fi
  sleep 5
done
echo "ClamAV needs 2 to 5 more minutes before uploads are accepted. Check: ${COMPOSE[*]} ps"
