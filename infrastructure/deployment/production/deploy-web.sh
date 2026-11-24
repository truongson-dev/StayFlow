#!/usr/bin/env bash
# Deploy the sealed PWA/Console images to the manual Compose stack (CD Web, runs on prod over ssh).
#   ssh prod 'bash -s -- <pwa@sha256:…> <console@sha256:…>' < infrastructure/deployment/production/deploy-web.sh
# Only PWA_IMAGE/CONSOLE_IMAGE change; backend, DB, LiveKit and nginx are untouched.
# The previous env is kept under /srv/stayflow/backups and restored when the new containers fail.
set -euo pipefail
pwa="${1:-}" console="${2:-}"
env_file="${STAYFLOW_PRODUCTION_ENV:-/etc/stayflow/deployment.production.env}"
compose="${STAYFLOW_PRODUCTION_COMPOSE:-/srv/stayflow/release/deployment/production/docker-compose.manual.yml}"
backups="${STAYFLOW_BACKUP_DIR:-/srv/stayflow/backups}"
export DOCKER_CONFIG="${DOCKER_CONFIG:-/srv/stayflow/state/registry-auth}"
die() { echo "deploy-web: $*" >&2; exit 1; }
digest='^[a-zA-Z0-9][a-zA-Z0-9./:_-]*-(pwa|console)@sha256:[0-9a-f]{64}$'
[[ $pwa =~ $digest && $pwa == *-pwa@* ]] || die "PWA image must be an immutable …-pwa@sha256:<digest>"
[[ $console =~ $digest && $console == *-console@* ]] || die "Console image must be an immutable …-console@sha256:<digest>"
[[ -f $env_file && -f $compose ]] || die "missing $env_file or $compose"
for key in PWA_IMAGE CONSOLE_IMAGE; do
  [[ $(grep -c "^$key=" "$env_file") == 1 ]] || die "$key must appear exactly once in $env_file"
done
dc() { docker compose --env-file "$1" -f "$compose" "${@:2}"; }
current() { sed -n "s/^$1=//p" "$env_file"; }
if [[ $(current PWA_IMAGE) == "$pwa" && $(current CONSOLE_IMAGE) == "$console" ]]; then
  echo "PWA and Console already run the sealed images"
  exit 0
fi

# Pull first: a missing image stops here, before the running containers are touched.
docker pull --quiet "$pwa" >/dev/null
docker pull --quiet "$console" >/dev/null

umask 077
backup="$backups/web-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup"
cp -p "$env_file" "$backup/deployment.production.env"
next="$(mktemp "$env_file.next.XXXXXX")"
trap 'rm -f "$next"' EXIT
sed -e "s|^PWA_IMAGE=.*|PWA_IMAGE=$pwa|" -e "s|^CONSOLE_IMAGE=.*|CONSOLE_IMAGE=$console|" "$env_file" > "$next"
chmod 600 "$next"
dc "$next" config --quiet
mv "$next" "$env_file"
echo "Env backup: $backup"
if ! dc "$env_file" up -d --no-deps --pull never --wait --wait-timeout 240 pwa console; then
  echo "deploy-web: new containers are not healthy; restoring the previous images" >&2
  cp -p "$backup/deployment.production.env" "$env_file"
  dc "$env_file" up -d --no-deps --pull never --wait --wait-timeout 240 pwa console || true
  exit 1
fi
dc "$env_file" ps pwa console
