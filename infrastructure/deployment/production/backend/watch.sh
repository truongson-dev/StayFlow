#!/usr/bin/env bash
# watch.sh — watches the new live color after a deploy and rolls back by itself. Started by bg.sh (setsid), no arguments:
# it reads $STATE_DIR/watch.state, which bg.sh wrote at the switch. Status: ./status.sh. Log: $STATE_DIR/watch.log.
#
# For WATCH_SECONDS (1 hour) after the switch, every tick (10s):
#   - readiness of the live color; failing 3 probes in a row                     -> roll back, whatever the traffic
#   - every 3rd tick (30s), CUMULATIVE since the switch, from the private nginx access log:
#     at least 50 requests and at least 2% of them answered 5xx (502/503/504 count, 4xx never) -> roll back at once
# Rollback = ./switch.sh --auto (same transaction as a manual switch); the failed color is left running to investigate;
# a failing switch is retried WATCH_ROLLBACK_ATTEMPTS times, one tick apart, then ROLLBACK_FAILED + a "NGHIÊM TRỌNG"
# alert; nothing else retries. Telegram gets the reason and the first 5 errors (time status METHOD path upstream_status;
# never a query string, header or body). Ends PASSED when the hour is over; CANCELLED when a person switched by hand.
# Exit codes: 0 finished (any outcome that is not a failed rollback) | 1 rollback failed or watch broke.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
require_state

exec 8<>"$WATCH_LOCK"
flock -n 8 || { echo "Một watch khác đang chạy."; exit 0; }
[ "$(watch_get STATUS)" = RUNNING ] || { echo "Không có watch nào để chạy (STATUS=$(watch_get STATUS))."; exit 0; }

LIVE_COLOR=$(watch_get LIVE); PREVIOUS=$(watch_get PREVIOUS)
SWITCHED_AT=$(watch_get SWITCHED_AT); DEADLINE=$(watch_get DEADLINE); TAG=$(watch_get TAG)
case "$LIVE_COLOR" in blue|green) ;; *) die "watch.state hỏng: LIVE=$LIVE_COLOR" ;; esac
[[ "$SWITCHED_AT" =~ ^[0-9]+$ && "$DEADLINE" =~ ^[0-9]+$ ]] || die "watch.state hỏng: thời gian"
watch_put "PID=$$"

FINISHED=0
on_exit() {
  # Dying without a verdict must not leave RUNNING behind: bg.sh would refuse to deploy for nothing.
  [ "$FINISHED" = 1 ] || watch_finish "STATUS=ABORTED" "NOTE=watch stopped without a verdict" || true
}
trap on_exit EXIT
trap 'exit 143' TERM INT

log() { echo "$(date '+%F %T') $*"; }

# Prints total / errors / error lines for everything since the switch. A failing `docker logs` is "no data", never a
# reason to roll back.
collect() {
  docker logs --since "$SWITCHED_AT" "$NGINX" 2>&1 | python3 "$DIR/logstats.py" --since "$SWITCHED_AT" --limit 5 || true
}

finish() {   # finish <STATUS> <note>   (a verdict a person already wrote, CANCELLED, stays: see watch_finish)
  watch_finish "STATUS=$1" "NOTE=$2" || log "$1 không ghi được: trạng thái đã có kết luận khác ($(watch_get STATUS))"
  FINISHED=1
  log "$1: $2"
}

rollback() {   # rollback <reason>
  local reason="$1" report errors rc=0 busy=0 failed=0
  report=$(collect)
  errors=$(sed -n 's/^error=/  /p' <<<"$report")
  log "ROLLBACK: $reason"
  while :; do
    # --to: the color we roll BACK to, checked inside switch.sh's lock. Without it a person who switched back first
    # would be flipped to the bad color again by this late retry.
    "$DIR/switch.sh" --auto --to "$PREVIOUS" --reason "$reason" && rc=0 || rc=$?
    case "$rc" in
      0|"$EX_NOOP") break ;;
      "$EX_BUSY")
        busy=$((busy + 1)); [ "$busy" -lt "$WATCH_BUSY_ATTEMPTS" ] || break
        log "deploy lock đang bị giữ (lần $busy), thử lại" ;;
      *)
        # A transient failure (nginx could not reach the way back for a moment, a reload hiccup) must not leave visitors
        # on a failing color: try again, still under switch.sh's lock and still naming the color we return to.
        failed=$((failed + 1)); [ "$failed" -lt "$WATCH_ROLLBACK_ATTEMPTS" ] || break
        log "rollback thất bại (switch.sh exit $rc, lần $failed/$WATCH_ROLLBACK_ATTEMPTS), thử lại" ;;
    esac
    sleep "$WATCH_TICK"
  done
  if [ "$rc" = "$EX_NOOP" ]; then
    finish CANCELLED "$PREVIOUS is already live (switched by hand first); no automatic rollback needed"
    notify info "Watch $LIVE_COLOR ($TAG) muốn rollback ($reason) nhưng $PREVIOUS đã live (chuyển tay trước). Không chuyển thêm."
    return 0
  fi
  if [ "$rc" = 0 ]; then
    finish ROLLED_BACK "$reason"
    notify alert "TỰ ROLLBACK $LIVE_COLOR ($TAG) -> $PREVIOUS. Lý do: $reason.
5 lỗi đầu (giờ status METHOD path upstream_status):
${errors:-  (không có dòng lỗi 5xx trong log)}
$LIVE_COLOR vẫn chạy để điều tra; $PREVIOUS đang phục vụ khách."
    return 0
  fi
  finish ROLLBACK_FAILED "$reason (switch.sh exit $rc)"
  notify alert "NGHIÊM TRỌNG: ROLLBACK THẤT BẠI sau nhiều lần thử ($LIVE_COLOR ($TAG) -> $PREVIOUS, switch.sh exit $rc). Lý do muốn rollback: $reason. XỬ LÝ TAY NGAY: ./status.sh, ./switch.sh"
  return 1
}

log "watch $LIVE_COLOR ($TAG) từ $(date -d "@$SWITCHED_AT" '+%T'), đến $(date -d "@$DEADLINE" '+%T'); trước đó: $PREVIOUS"
fails=0 tick=0
while :; do
  if [ "$(now)" -ge "$DEADLINE" ]; then
    finish PASSED "stable for $((WATCH_SECONDS / 60)) minutes"
    notify info "Ổn định: $LIVE_COLOR ($TAG) chạy $((WATCH_SECONDS / 60)) phút không vi phạm luật rollback. $PREVIOUS giữ làm đường lui $IDLE_MAX_DAYS ngày."
    exit 0
  fi
  # A person took over (switch.sh --yes sets CANCELLED) or the live color is no longer the one we watch.
  if [ "$(watch_get STATUS)" != RUNNING ]; then
    FINISHED=1; log "dừng: $(watch_get STATUS)"; exit 0
  fi
  read_live
  if [ "$LIVE" != "$LIVE_COLOR" ]; then
    finish CANCELLED "live is now $LIVE (switched by hand)"
    notify info "Watch $LIVE_COLOR ($TAG) dừng: live đã là $LIVE (chuyển tay)."
    exit 0
  fi

  if ready_probe "$LIVE_COLOR"; then
    fails=0
  else
    fails=$((fails + 1))
    log "readiness $LIVE_COLOR lỗi ($fails/$WATCH_HEALTH_FAILS)"
    if [ "$fails" -ge "$WATCH_HEALTH_FAILS" ]; then
      rollback "readiness của $LIVE_COLOR lỗi $WATCH_HEALTH_FAILS lần liên tiếp"; exit $?
    fi
  fi

  tick=$((tick + 1))
  if [ $((tick % WATCH_STATS_EVERY)) = 0 ]; then
    out=$(collect)
    total=$(sed -n 's/^total=//p' <<<"$out"); errors=$(sed -n 's/^errors=//p' <<<"$out")
    [[ "$total" =~ ^[0-9]+$ ]] || total=0
    [[ "$errors" =~ ^[0-9]+$ ]] || errors=0
    log "tổng $total request, $errors lỗi 5xx"
    if [ "$total" -ge "$WATCH_MIN_REQUESTS" ] && [ $((errors * 100)) -ge $((WATCH_ERROR_PERCENT * total)) ]; then
      rollback "$errors/$total request lỗi 5xx (>= $WATCH_ERROR_PERCENT%) kể từ lúc chuyển"; exit $?
    fi
  fi
  sleep "$WATCH_TICK"
done
