#!/usr/bin/env bash
# clock.sh [-P7D] — recreate only staging backend behind wall time, or restore real time with no argument.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

[ $# -le 1 ] || die "Dùng: ./clock.sh [-P7D] (không tham số: giờ thật, bật lại push và DiFlow)"
OFFSET="${1:-}"
[ $# = 0 ] || [ -n "$OFFSET" ] || die "Offset không được rỗng; bỏ tham số để về giờ thật"
[ -z "$OFFSET" ] || [[ "$OFFSET" =~ ^-[A-Za-z0-9.+-]+$ ]] || die "Cần duration âm ISO-8601 như -P7D, không dùng ngày cố định"
[[ "$HEALTH_WAIT_SECONDS" =~ ^[1-9][0-9]*$ ]] && [ "$HEALTH_WAIT_SECONDS" -ge 2 ] || die "HEALTH_WAIT_SECONDS phải >= 2"
take_lock
[ -f "$ENV_FILE" ] && [ -f "$SECRETS_FILE" ] || die "Chưa có state staging; deploy trước"
docker info >/dev/null || die "Docker chưa sẵn sàng"
check_backend_env
check_secrets "$SECRETS_FILE"

umask 077
trap 'rm -f -- "$ENV_FILE.tmp"' EXIT
{
  sed '/^STAGING_CLOCK_OFFSET=/d; /^STAGING_DELIVERY_ENABLED=/d' "$ENV_FILE"
  clock_settings "$OFFSET"
} > "$ENV_FILE.tmp"
# Same guard as application startup, with the proposed config; the running state is still unchanged.
if ! ENV_FILE="$ENV_FILE.tmp" env_compose run --rm --no-deps -T --entrypoint java backend \
    -Dloader.main=com.diid.stayflow.shared.bootstrap.config.StagingClockPreflight \
    -cp /app/backend.jar org.springframework.boot.loader.launch.PropertiesLauncher; then
  die "Clock preflight thất bại (90s, buộc dừng sau 5s): cần duration âm ISO-8601, tối đa P31D, push và DiFlow tắt. Backend đang chạy giữ nguyên."
fi
mv "$ENV_FILE.tmp" "$ENV_FILE"
env_compose up -d --no-deps --force-recreate backend \
  || die "Recreate backend lỗi; state còn để kiểm tra và chạy lại ./clock.sh"
[ "$(wait_healthy "$BACKEND_CONTAINER")" = healthy ] \
  || die "Backend không healthy sau ${HEALTH_WAIT_SECONDS}s; xem docker logs $BACKEND_CONTAINER"
if [ -n "$OFFSET" ]; then
  ok "Clock offset $OFFSET; push, guest web push và DiFlow tắt. Đồng bộ Playwright clock; không dùng voice."
else
  ok "Giờ thật; push, guest web push và DiFlow bật lại. Backlog outbox được gửi với occurred_at gốc."
fi
