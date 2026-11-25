#!/usr/bin/env bash
# status.sh — blue/green status. Read-only: changes nothing.
#
#   ./status.sh
#
# Shows the live and spare color, where nginx REALLY sends visitors, the watch of the last deploy and the age of the
# spare. Exit 1 when prod is broken or the generated state disagrees with nginx.
set -uo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
parse_yes "$@"

read_live
LIVE_S=$(state "$LIVE");  LIVE_V=$(version "$LIVE")
IDLE_S=$(state "$IDLE");  IDLE_V=$(version "$IDLE")
ACTUAL=$(actual_live)
if routing_ok; then ROUTE="${G}ok${N}"; else ROUTE="${R}LỖI${N}"; fi
if ready_probe "$LIVE"; then READY="${G}ok${N}"; else READY="${Y}không trả lời${N} (image cũ chưa có readiness, hoặc backend hỏng)"; fi

echo
row "LIVE" "$LIVE" "$LIVE_V" "$LIVE_S" "← khách đang dùng"
row "IDLE" "$IDLE" "$IDLE_V" "$IDLE_S" "← dự phòng (đường lui)"
echo
case "$ACTUAL" in
  "$LIVE")    ok "nginx thực tế gửi khách tới $(up "$ACTUAL") — khớp state" ;;
  nginx-down) echo "  ${R}✘ nginx KHÔNG chạy${N}" ;;
  unknown)    warn "Không xác định được nginx đang gửi khách tới đâu" ;;
  *)          echo "  ${R}✘ LỆCH: state ghi $(up "$LIVE") nhưng nginx thực tế gửi khách tới $(up "$ACTUAL")${N}"
              info "Thường do sửa file mà chưa reload. Chưa sửa xong thì switch/retire sẽ từ chối." ;;
esac
echo "  Request qua nginx: $ROUTE     Readiness $LIVE: $READY"

# The trusted listener admits only the edge's address: warn when the generated state holds a different one.
EDGE_NOW=$(edge_ip)
if [ -n "$EDGE_NOW" ] && ! grep -q "$EDGE_NOW 1;" "$UPSTREAM" 2>/dev/null; then
  echo "  ${Y}!${N} $EDGE_CONTAINER có IP $EDGE_NOW nhưng state nginx không tin IP đó: cổng admin đang từ chối. Chạy ./switch.sh hoặc bg.sh để ghi lại, hoặc xem README."
fi

# --- Watch of the last deploy -----------------------------------------------------------------------------------
W=$(watch_get STATUS)
if [ -n "$W" ]; then
  case "$W" in
    RUNNING)
      if watch_alive; then
        echo "  Watch: ${B}RUNNING${N} $(watch_get TAG) trên $(watch_get LIVE), tới $(date -d "@$(watch_get DEADLINE)" '+%F %T' 2>/dev/null || echo '?')"
      else
        echo "  Watch: ${R}RUNNING nhưng tiến trình đã chết${N} (bg.sh sẽ đánh dấu ABORTED ở lần sau)"
      fi ;;
    PASSED)          echo "  Watch: ${G}PASSED${N} $(watch_get TAG)" ;;
    ROLLED_BACK|ROLLBACK_FAILED) echo "  Watch: ${R}$W${N} $(watch_get TAG): $(watch_get NOTE)" ;;
    *)               echo "  Watch: $W $(watch_get NOTE)" ;;
  esac
fi
SINCE=$(cat "$IDLE_SINCE" 2>/dev/null || true)
if [[ "$SINCE" =~ ^[0-9]+$ ]] && [ "$IDLE_S" != stopped ] && [ "$IDLE_S" != missing ]; then
  echo "  $(up "$IDLE") làm dự phòng $((($(now) - SINCE) / 86400)) ngày; tự dừng sau $IDLE_MAX_DAYS ngày (reap.sh)."
fi
echo

# --- What to do -------------------------------------------------------------------------------------------------
if [ "$ACTUAL" != "$LIVE" ] && [ "$ACTUAL" != unknown ]; then
  echo "  ${R}${B}→ Trạng thái không nhất quán. Xử lý tay trước.${N}"
  exit 1
fi
if [ "$LIVE_S" != healthy ] || ! routing_ok; then
  echo "  ${R}${B}→ PROD ĐANG HỎNG.${N}"
  case "$IDLE_S" in
    healthy)  echo "    $(up "$IDLE") vẫn khoẻ → ./switch.sh để chuyển khách sang." ;;
    stopped)  echo "    $(up "$IDLE") đang tắt → ./unretire.sh rồi ./switch.sh" ;;
    *)        echo "    $(up "$IDLE") không sẵn sàng → phải sửa tay." ;;
  esac
  exit 1
fi

case "$IDLE_S" in
  healthy)
    echo "  ${B}→ Bản trước ($(up "$IDLE") $IDLE_V) vẫn chạy làm đường lui.${N}"
    echo "    Lỗi      → ./switch.sh   (khách quay về $(up "$IDLE"), dưới 1 giây)"
    echo "    Lỗi gần đây → ./errors.sh"
    echo "    Deploy mới thay $(up "$IDLE"); bị từ chối khi watch còn chạy."
    ;;
  starting|unhealthy)
    echo "  ${B}→ $(up "$IDLE") chạy nhưng không khoẻ ($IDLE_S) → ./retire.sh, hoặc xem: docker logs $(container "$IDLE")${N}"
    ;;
  stopped)
    echo "  ${B}→ Sẵn sàng. Deploy tiếp sẽ vào $(up "$IDLE").${N}"
    info "  Cần bản cũ ($IDLE_V) quay lại? ./unretire.sh"
    ;;
  missing)
    echo "  ${B}→ Sẵn sàng. Deploy tiếp sẽ vào $(up "$IDLE").${N}"
    ;;
esac
echo
