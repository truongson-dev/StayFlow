#!/usr/bin/env bash
# up-index.sh — bat trang index dung chung cua may test.
#
#   ./up-index.sh
#
# Chay lai thi chi cap nhat cau hinh; noi dung trang nam trong $STAGING_DIR/public.
# Container bind-mount thu muc public/: neu thu muc tren may bi thay (xoa roi tao
# lai, doi ten) sau khi container chay, container van thay thu muc CU (loi 2026-10:
# index dung o ban 14/10). Phat hien bang inode va tao lai container.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

[ -f "$STAGING_DIR/.env" ] || die "Thiếu $STAGING_DIR/.env (xem infrastructure/deployment/staging/.env.example)"
take_lock
docker info >/dev/null || die "Docker chưa sẵn sàng"

STAGING_BIND="$(bind_address)"
refresh_index
export STAGING_BIND PUBLIC_DIR INDEX_PORT

recreate=()
if [ "$(state "$INDEX_CONTAINER")" != missing ]; then
  host=$(stat -c '%i' "$PUBLIC_DIR")
  seen=$(docker exec "$INDEX_CONTAINER" stat -c '%i' /usr/share/nginx/html 2>/dev/null || true)
  if [ "$host" != "$seen" ]; then
    warn "index đang phục vụ thư mục cũ (inode ${seen:-?}, trên máy $host); tạo lại container"
    recreate=(--force-recreate)
  fi
fi

echo "==> index"
docker compose -f "$DIR/index.yml" up -d "${recreate[@]}"

printf '==> chờ index healthy'
if [ "$(HEALTH_WAIT_SECONDS=60 wait_healthy "$INDEX_CONTAINER")" != healthy ]; then
  docker logs --tail 40 "$INDEX_CONTAINER" >&2 || true
  die "Index không healthy."
fi

echo
ok "Index  $(port_url "$INDEX_PORT")"
