#!/usr/bin/env bash
# unretire.sh — start the SPARE color again (after ./retire.sh or after reap.sh stopped it: you need the way back).
#
#   ./unretire.sh
#
# Does not touch nginx: visitors stay on the live color. Not dangerous, so no question.
# Starts the old container (docker start): same image and configuration as when it was stopped.
# Restarts its one-week clock ($STATE_DIR/idle.since), so reap.sh does not stop it again at once.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
parse_yes "$@"
require_state
take_lock

read_live
LIVE_S=$(state "$LIVE");  LIVE_V=$(version "$LIVE")
IDLE_S=$(state "$IDLE");  IDLE_V=$(version "$IDLE")

echo
row "LIVE" "$LIVE" "$LIVE_V" "$LIVE_S" "← khách đang dùng"
row "IDLE" "$IDLE" "$IDLE_V" "$IDLE_S" "← dự phòng"
echo

case "$IDLE_S" in
  healthy)            ok "$(up "$IDLE") $IDLE_V đang chạy rồi. Không cần bật lại."; exit 0 ;;
  starting|unhealthy) warn "$(up "$IDLE") đang chạy nhưng $IDLE_S. Xem: docker logs $(container "$IDLE")"; exit 1 ;;
  missing)            die "Không có container $(up "$IDLE") để bật lại (chưa từng deploy vào màu này)." ;;
esac

printf '  Bật lại %s %s (không đụng nginx) ' "$(up "$IDLE")" "$IDLE_V"
docker start "$(container "$IDLE")" >/dev/null

st=$(state "$IDLE")
[ "$(wait_healthy "$(container "$IDLE")")" = healthy ] && st=healthy || st=$(state "$IDLE")

if [ "$st" != healthy ]; then
  docker logs --tail 40 "$(container "$IDLE")" >&2 || true
  dstop "$(container "$IDLE")" >/dev/null || true
  history "unretire $IDLE $IDLE_V   FAIL ($st, da tat lai)"
  die "$(up "$IDLE") không lên healthy ($st). Đã tắt lại. Khách vẫn dùng $(up "$LIVE")."
fi
echo "$(now)" > "$IDLE_SINCE" 2>/dev/null || warn "không ghi được $IDLE_SINCE"
history "unretire $IDLE $IDLE_V   ok"

echo
ok "$(up "$IDLE") $IDLE_V chạy lại, healthy. Khách vẫn dùng $(up "$LIVE") $LIVE_V."
echo "    Muốn khách quay về bản này: ${B}./switch.sh${N}"
echo
