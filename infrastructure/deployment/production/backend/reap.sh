#!/usr/bin/env bash
# reap.sh — stop the spare color once it has been spare for IDLE_MAX_DAYS (7). Run daily by stayflow-bg-reap.timer
# (backend/systemd/). Returns its RAM to the host; ./unretire.sh starts it again.
#
# Stops (never removes) only a color that is NOT live, only while the live color is healthy and nginx really sends
# visitors to it, and never while a watch is still running (the spare is its rollback target).
# The clock is $STATE_DIR/idle.since, written at each switch and at unretire. No clock file = nothing is stopped.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
require_state
take_lock

read_live
case "$(state "$IDLE")" in stopped|missing) echo "Không có gì để dừng ($IDLE đã tắt)."; exit 0 ;; esac
since=$(cat "$IDLE_SINCE" 2>/dev/null || true)
[[ "$since" =~ ^[0-9]+$ ]] || { echo "Chưa có $IDLE_SINCE: không dừng gì (chạy ./unretire.sh hoặc đợi lần switch sau)."; exit 0; }
age_days=$(( ($(now) - since) / 86400 ))
[ "$age_days" -ge "$IDLE_MAX_DAYS" ] || { echo "$IDLE mới $age_days ngày (< $IDLE_MAX_DAYS): giữ."; exit 0; }
watch_alive && { echo "Watch còn chạy: giữ $IDLE."; exit 0; }
[ "$(state "$LIVE")" = healthy ] && [ "$(actual_live)" = "$LIVE" ] && routing_ok \
  || die "$LIVE (live) không khoẻ hoặc nginx lệch: KHÔNG dừng $IDLE (đường lui duy nhất)."

IDLE_V=$(version "$IDLE")
dstop "$(container "$IDLE")" >/dev/null \
  || { history "reap     $IDLE $IDLE_V   FAIL"; die "docker stop $(container "$IDLE") lỗi"; }
history "reap     $IDLE $IDLE_V   ok   (idle $age_days days, live=$LIVE)"
notify info "Đã dừng $IDLE $IDLE_V sau $age_days ngày làm đường lui (live: $LIVE). Bật lại: ./unretire.sh."
ok "Đã dừng $IDLE $IDLE_V (idle $age_days ngày)."
