#!/usr/bin/env bash
# bootstrap.sh [--adopt] — first-time setup of the blue/green nginx. Run by hand once, after $STATE_DIR is prepared
# (infrastructure/deployment/production/README.md). Refuses to run twice (the generated nginx state exists).
#
#   ./bootstrap.sh            EMPTY host: database -> media volume -> BLUE (image from $STATE_DIR/.env.blue) -> nginx
#   ./bootstrap.sh --adopt    host that already runs ONE backend container named like a color (the manual Compose
#                             stack's stayflow-backend-blue): keeps the database, network, volume and that container
#                             exactly as they are, writes the state for it as the live color and starts the private
#                             nginx in front of it. No visitor is moved: the edge still points where it pointed.
#                             The first ./bg.sh then deploys the other color.
#
# Also generates ADMIN_EDGE_SECRET once (the admin marker shared by nginx and the backend) into $STATE_DIR/.env.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
ADOPT=0
case "${1:-}" in
  "") ;;
  --adopt) ADOPT=1 ;;
  -h|--help) sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0"; exit 0 ;;
  *) die "Tham số lạ: $1  (xem --help)" ;;
esac

[ -f "$STATE_DIR/.env" ] || die "Thiếu $STATE_DIR/.env. Xem infrastructure/deployment/production/README.md (chuẩn bị state)."
for c in blue green; do
  [ -f "$STATE_DIR/.env.$c" ] || printf 'SLOT=%s\nIMAGE=\n' "$c" > "$STATE_DIR/.env.$c"
done
require_state
take_lock

[ ! -s "$UPSTREAM" ] || die "Đã bootstrap ($UPSTREAM tồn tại). Dùng ./status.sh và ./bg.sh."
REPOSITORY=$(env_value BACKEND_IMAGE_REPOSITORY)
[ -n "$REPOSITORY" ] || die "Thiếu BACKEND_IMAGE_REPOSITORY trong $STATE_DIR/.env"

# --- Admin marker secret: once, never rotated silently ---------------------------------------------------------------
if [ -z "$(env_value ADMIN_EDGE_SECRET)" ]; then
  secret=$(openssl rand -hex 32)
  [ -s "$STATE_DIR/.env" ] && [ -n "$(tail -c1 "$STATE_DIR/.env")" ] && echo >> "$STATE_DIR/.env"
  printf 'ADMIN_EDGE_SECRET=%s\n' "$secret" >> "$STATE_DIR/.env"
  unset secret
  ok "Đã sinh ADMIN_EDGE_SECRET (trong $STATE_DIR/.env, không in ra)."
fi

mkdir -p "$(dirname "$UPSTREAM")"
[ -e "$UPSTREAM" ] || { umask 077; : > "$UPSTREAM"; }   # holds the marker secret

if [ "$ADOPT" = 1 ]; then
  # --- Adopt: exactly one color container, running and healthy, in a database/network/volume that already exist ----
  docker network inspect "$NET" >/dev/null 2>&1 || die "Không có mạng $NET."
  docker volume inspect "$MEDIA_VOLUME" >/dev/null 2>&1 || die "Không có volume $MEDIA_VOLUME."
  [ "$(docker inspect -f '{{.State.Health.Status}}' "$DB" 2>/dev/null)" = healthy ] || die "$DB không healthy."
  found=""
  for c in blue green; do
    [ "$(state "$c")" = missing ] || found="$found $c"
  done
  found="${found# }"
  case "$found" in
    blue|green) ;;
    "")         rm -f "$UPSTREAM"; die "Không có container màu nào để nhận (cần đúng một, vd $(container blue))." ;;
    *)          rm -f "$UPSTREAM"; die "Có cả hai màu ($found): không phải tình huống adopt." ;;
  esac
  COLOR="$found"
  OTHER=blue; [ "$COLOR" = blue ] && OTHER=green
  [ "$(state "$COLOR")" = healthy ] || { rm -f "$UPSTREAM"; die "$(container "$COLOR") không healthy ($(state "$COLOR"))."; }
  # Record the image it runs, so status shows it (the digest is a repo digest of the image the container uses).
  image_id=$(docker inspect -f '{{.Image}}' "$(container "$COLOR")")
  digest=$(docker image inspect -f '{{range .RepoDigests}}{{println .}}{{end}}' "$image_id" 2>/dev/null \
           | grep -m1 "^$REPOSITORY@sha256:" || true)
  if [ -n "$digest" ]; then
    { grep -v '^IMAGE=' "$STATE_DIR/.env.$COLOR" || true; echo "IMAGE=$digest"; } > "$STATE_DIR/.env.$COLOR.tmp"
    cat "$STATE_DIR/.env.$COLOR.tmp" > "$STATE_DIR/.env.$COLOR"; rm -f "$STATE_DIR/.env.$COLOR.tmp"
  else
    warn "Không tìm được digest của image đang chạy trong $REPOSITORY; .env.$COLOR giữ nguyên."
  fi
  write_state "$COLOR" "$OTHER"
  echo "==> nginx riêng (chưa có khách đi qua)"
  nginx_compose up -d
  printf '==> chờ %s healthy' "$NGINX"
  [ "$(wait_healthy "$NGINX")" = healthy ] || { docker logs --tail 40 "$NGINX" >&2 || true; die "$NGINX không healthy."; }
  [ "$(actual_live)" = "$COLOR" ] || die "nginx không tới được $COLOR. Xem: docker logs $NGINX"
  history "bootstrap   adopt $COLOR $(version "$COLOR")   ok"
  ok "Đã nhận $(container "$COLOR") làm màu live. $NGINX sẵn sàng; chưa có khách nào đi qua."
else
  # --- Fresh host ---------------------------------------------------------------------------------------------------
  for c in blue green; do
    [ "$(state "$c")" = missing ] || die "Đã có container $(container "$c"). Dùng ./bootstrap.sh --adopt, hoặc ./status.sh và ./bg.sh."
  done
  [ -n "$(sed -n 's/^IMAGE=//p' "$STATE_DIR/.env.blue")" ] || die "Thiếu IMAGE trong $STATE_DIR/.env.blue"

  echo "==> DB"
  db_compose up -d
  printf '==> chờ %s healthy' "$DB"
  [ "$(wait_healthy "$DB")" = healthy ] || die "$DB không healthy. Xem: docker logs $DB"

  # Shared by both colors; created outside the app Compose: it belongs to prod, not to blue or green.
  docker volume inspect "$MEDIA_VOLUME" >/dev/null 2>&1 || docker volume create "$MEDIA_VOLUME" >/dev/null
  ok "volume $MEDIA_VOLUME"

  echo "==> BLUE (Flyway migrate DB ở lần khởi động này)"
  app_compose blue up -d
  printf '==> chờ %s healthy (tối đa %ss)' "$(container blue)" "$HEALTH_WAIT_SECONDS"
  if [ "$(wait_healthy "$(container blue)")" != healthy ]; then
    docker logs --tail 40 "$(container blue)" >&2 || true
    history "bootstrap   FAIL (blue khong healthy)"
    rm -f "$UPSTREAM"
    die "BLUE không healthy. Sửa cấu hình rồi xoá container blue và chạy lại."
  fi

  echo "==> nginx"
  write_state blue green
  nginx_compose up -d
  printf '==> chờ %s healthy' "$NGINX"
  [ "$(wait_healthy "$NGINX")" = healthy ] || { docker logs --tail 40 "$NGINX" >&2 || true; die "$NGINX không healthy."; }
  [ "$(actual_live)" = blue ] || die "nginx không tới được blue. Xem: docker logs $NGINX"
  history "bootstrap   blue $(version blue)   ok"
fi

echo
"$DIR/status.sh" || true
