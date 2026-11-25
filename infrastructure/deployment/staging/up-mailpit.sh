#!/usr/bin/env bash
# up-mailpit.sh — bat hop thu dung chung cua may test.
#
#   ./up-mailpit.sh
#
# Chay mot lan la du: container `restart: unless-stopped` nen song qua reboot.
# Chay lai thi chi cap nhat cau hinh, mail cu van con (nam trong volume).
#
# Phai bat TRUOC khi co moi truong nao gui mail, nhung khong bat buoc bat
# truoc khi tao moi truong: mang dung chung do lib.sh tao, khong do compose.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

[ -f "$STAGING_DIR/.env" ] || die "Thiếu $STAGING_DIR/.env (xem infrastructure/deployment/staging/.env.example)"
check_mail_sink
take_lock
docker info >/dev/null || die "Docker chưa sẵn sàng"

STAGING_BIND="$(bind_address)"
ensure_mail_network
export STAGING_BIND MAIL_NETWORK MAILPIT_UI_PORT

echo "==> mailpit"
docker compose -f "$DIR/mailpit.yml" up -d

printf '==> chờ mailpit healthy'
if [ "$(HEALTH_WAIT_SECONDS=60 wait_healthy stayflow-stg-mailpit)" != healthy ]; then
  docker logs --tail 40 stayflow-stg-mailpit >&2 || true
  die "Mailpit không healthy."
fi

refresh_index

echo
ok "Hộp thư  $(port_url "$MAILPIT_UI_PORT")"
info "SMTP không publish ra cổng nào; môi trường gọi qua mạng $MAIL_NETWORK"
