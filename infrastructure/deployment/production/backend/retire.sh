#!/usr/bin/env bash
# retire.sh — stop the SPARE color (the one visitors do NOT use) once the new version is trusted.
#
#   ./retire.sh          asks you to type the color that will be stopped
#   ./retire.sh --yes    no question (when you are sure)
#
# Stops the SPARE color early (reap.sh does it by itself after a week). Cannot stop the color visitors use:
#   - only a color that is not the live one in the generated nginx state
#   - and nginx is asked where it REALLY sends visitors; a mismatch refuses
#   - a live color that is not healthy refuses (the spare is the only way back)
#   - refused while the watch of the last deploy still runs (the spare is its rollback target)
#
# Slip of the hand: ./unretire.sh starts it again. The container is only stopped, never removed.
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
  stopped|missing) ok "$(up "$IDLE") đã tắt sẵn. Không có gì để retire."; exit 0 ;;
esac
watch_alive && die "Watch của lần deploy trước còn chạy: $(up "$IDLE") là đường lui của nó. Đợi watch xong (./status.sh)."

# Safety check. Runs again after the person confirms, because things may have changed meanwhile.
safety_check() {
  [ "$(state "$LIVE")" = healthy ] \
    || die "$(up "$LIVE") (khách đang dùng) không khoẻ. KHÔNG tắt $(up "$IDLE") — đó là đường lui duy nhất. Xem ./status.sh"
  local actual
  actual=$(actual_live)
  [ "$actual" = "$LIVE" ] \
    || die "nginx thực tế gửi khách tới '$actual', không khớp state ($LIVE). Không tắt gì cả. Xem ./status.sh"
  routing_ok \
    || die "Request qua nginx đang lỗi. Không tắt đường lui. Xem ./status.sh"
}
safety_check
ok "Đã kiểm tra: khách đang dùng $(up "$LIVE") (khớp nginx thật), healthy."

echo
echo "  Sẽ ${R}${B}TẮT${N} $(up "$IDLE") $IDLE_V."
warn "Sau khi tắt, ./switch.sh không quay về $IDLE_V được nữa (cho tới khi ./unretire.sh)."
confirm "$IDLE" ""

safety_check
if ! dstop "$(container "$IDLE")" >/dev/null; then
  history "retire   $IDLE $IDLE_V   FAIL"
  die "docker stop $(container "$IDLE") lỗi"
fi
history "retire   $IDLE $IDLE_V   ok   (live=$LIVE $LIVE_V)"
notify info "Đã retire $IDLE $IDLE_V tay (live: $LIVE $LIVE_V)."

echo
ok "Đã tắt $(up "$IDLE") $IDLE_V. Khách vẫn dùng $(up "$LIVE") $LIVE_V."
echo "    Lỡ tay? ${B}./unretire.sh${N} → bật lại $(up "$IDLE") $IDLE_V (~10 giây, không đụng nginx)"
echo
