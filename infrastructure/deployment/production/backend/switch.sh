#!/usr/bin/env bash
# switch.sh — send visitors to the other color (e.g. the new version misbehaves: back to the old one).
#
#   ./switch.sh                       asks you to type the color that will receive visitors
#   ./switch.sh --yes                 no question (when you are sure)
#   ./switch.sh --auto --reason TEXT  used by watch.sh for an automatic rollback: no question, reason recorded
#   ./switch.sh --to <blue|green>     only make <color> live. Checked INSIDE the lock: when <color> is already live
#                                     nothing is switched (exit 3). watch.sh always passes the color it rolls back to, so
#                                     a person who switched first is never undone by a late automatic rollback.
#
# The other color keeps running for a week after a deploy, so this is one command and takes under a second: nginx
# reloads, sessions survive (both colors share the database and the signing keys).
# Only switches to a color that is running and healthy. It is a transaction: a failure, Ctrl+C or SIGTERM after the
# nginx state is rewritten puts the old state and nginx back. Success means nginx REALLY sends visitors to the new
# color (asked on the internal listener :81) and visitors get answers.
# A failed switch puts the old state back and proves nginx really went back; when it cannot prove it, it says so loudly.
# Exit codes: 0 switched | 1 refused or failed (state restored) | 3 --to color already live, nothing done
#             | 75 another deploy/switch holds the lock.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

ASSUME_YES=0 AUTO=0 REASON="" TO=""
while [ $# -gt 0 ]; do
  case "$1" in
    -y|--yes) ASSUME_YES=1 ;;
    --auto) AUTO=1; ASSUME_YES=1 ;;
    --reason) [ $# -ge 2 ] || die "--reason thiếu giá trị"; REASON="$2"; shift ;;
    --to) { [ $# -ge 2 ] && [ -n "$2" ]; } || die "--to thiếu giá trị (blue hoặc green)"; TO="$2"; shift ;;
    -h|--help) sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0"; exit 0 ;;
    *) die "Tham số lạ: $1  (xem --help)" ;;
  esac
  shift
done
[ "$AUTO" = 0 ] || [ -n "$REASON" ] || die "--auto cần --reason"
[ -z "$REASON" ] || [[ "$REASON" != *$'\n'* ]] || die "--reason chỉ một dòng"
case "$TO" in ""|blue|green) ;; *) die "--to chỉ nhận blue hoặc green, không phải: $TO" ;; esac

require_state
take_lock

read_live
if [ -n "$TO" ] && [ "$LIVE" = "$TO" ]; then
  echo "  $(up "$LIVE") đã là màu đang phục vụ khách: không chuyển gì."
  exit "$EX_NOOP"
fi
LIVE_S=$(state "$LIVE");  LIVE_V=$(version "$LIVE")
IDLE_S=$(state "$IDLE");  IDLE_V=$(version "$IDLE")

echo
row "LIVE" "$LIVE" "$LIVE_V" "$LIVE_S" "← khách đang dùng"
row "IDLE" "$IDLE" "$IDLE_V" "$IDLE_S" "← dự phòng"
echo

case "$IDLE_S" in
  healthy) ;;
  stopped) die "$(up "$IDLE") đang tắt. Bật lại trước: ./unretire.sh, rồi chạy lại ./switch.sh" ;;
  missing) die "Chưa có $(up "$IDLE"). Không có gì để chuyển sang." ;;
  *)       die "$(up "$IDLE") không khoẻ ($IDLE_S). Không chuyển. Khách vẫn ở $(up "$LIVE")." ;;
esac

ACTUAL=$(actual_live)
case "$ACTUAL" in
  "$LIVE")    ;;
  nginx-down) die "nginx không chạy. Bật nginx trước." ;;
  unknown)
    # nginx cannot identify LIVE when it cannot reach it: a crashed color, or a hung/partitioned one that Docker still
    # calls healthy (its healthcheck needs ~60s of failures). That is exactly when a switch is needed. Refuse only when
    # visitors DO get answers from somewhere that is neither color.
    if [ "$LIVE_S" = healthy ] && routing_ok; then
      die "Không xác định được nginx đang gửi khách tới đâu. Không làm gì. Xem ./status.sh"
    fi
    warn "nginx không tới được $(up "$LIVE") (Docker báo $LIVE_S): chuyển KHẨN CẤP."
    ;;
  *)          die "nginx thực tế đã gửi khách tới $(up "$ACTUAL"), nhưng state ghi $(up "$LIVE"). Lệch — không làm gì. Xem ./status.sh" ;;
esac

[ "$LIVE_S" = healthy ] || warn "$(up "$LIVE") đang $LIVE_S — đây là chuyển KHẨN CẤP."
echo "  Khách sẽ chuyển:  $(up "$LIVE") $LIVE_V  ──►  $(up "$IDLE") $IDLE_V"
confirm "$IDLE" ""

KIND=switch; [ "$AUTO" = 1 ] && KIND="auto-rollback"
if ! switch_live "$IDLE"; then
  if [ "$RESTORE_FAILED" = 1 ]; then
    history "$KIND   $LIVE $LIVE_V -> $IDLE $IDLE_V   FAIL (KHONG xac nhan duoc viec tra ve $LIVE)${REASON:+   $REASON}"
    notify alert "NGHIÊM TRỌNG: $KIND $LIVE -> $IDLE thất bại VÀ không xác nhận được việc trả về $LIVE. Kiểm tra nginx ngay: ./status.sh. ${REASON}"
    die "Chuyển sang $(up "$IDLE") thất bại và KHÔNG xác nhận được việc trả về $(up "$LIVE"). Xem ./status.sh ngay."
  fi
  history "$KIND   $LIVE $LIVE_V -> $IDLE $IDLE_V   FAIL (da tra ve $LIVE)${REASON:+   $REASON}"
  notify alert "$KIND $LIVE -> $IDLE THẤT BẠI, đã trả về $LIVE. ${REASON}"
  die "Không chuyển được sang $(up "$IDLE"); khách vẫn ở $(up "$LIVE")."
fi

# The color we left is now the spare: its one-week clock starts here.
echo "$(now)" > "$IDLE_SINCE" 2>/dev/null || warn "không ghi được $IDLE_SINCE"
history "$KIND   $LIVE $LIVE_V -> $IDLE $IDLE_V   ok${REASON:+   $REASON}"
# A person switching by hand takes over from the watch of the previous deploy (watch.sh sees it and stops).
if [ "$AUTO" = 0 ] && [ "$(watch_get STATUS)" = RUNNING ]; then
  watch_finish "STATUS=CANCELLED" "NOTE=manual switch to $IDLE" || true
fi
[ "$AUTO" = 1 ] || notify info "Đã chuyển tay: $LIVE $LIVE_V -> $IDLE $IDLE_V."

echo
ok "Khách đang dùng $(up "$IDLE") $IDLE_V (đã xác nhận qua nginx thật)."
case "$(state "$LIVE")" in
  stopped|missing) echo "    $(up "$LIVE") $LIVE_V đã dừng (./unretire.sh để chạy lại)." ;;
  *)               echo "    $(up "$LIVE") $LIVE_V vẫn chạy." ;;
esac
echo "    Đảo lại:            ${B}./switch.sh${N}"
echo
