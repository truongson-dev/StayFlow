#!/usr/bin/env bash
# stayflow-bluegreen-gate.sh — the ONLY thing the Grafana blue/green button can run on the production host.
#
# Installed as /opt/monitoring-exporters/stayflow-bluegreen-gate.sh and named as the forced command of ONE ssh key in
# /root/.ssh/authorized_keys (restrict, no forwarding, no pty). The central gateway has already checked that the person
# is a Grafana Admin; this script trusts nothing else it is told and accepts exactly these requests:
#
#   status                                 read-only: mode, live color, state of both colors, watch
#   check  <blue|green> <login> <grafana id>   dry run of every guard below; changes nothing
#   switch <blue|green> <login> <grafana id>   guards, then the EXISTING backend/switch.sh --yes --to <color>
#   denied <login> <grafana id> <role>     audit line for a person the gateway refused (never switches)
#
# Anything else (other words, other characters, a third color, extra arguments, a newline) is refused before any file
# is read. There is no second switch implementation: the guards here only produce a clear reason BEFORE the call, and
# switch.sh keeps its own guards, its lock and its transaction (nginx -t, reload, proof that visitors get answers,
# restore on failure). Its history.log line carries "grafana:<login>" as the person.
#
# Guards, in this order (the first one that holds is the answer):
#   not_enabled         blue/green is not set up on this host (no generated nginx state / no blue/green scripts)
#   busy                another gate request is running (one at a time, flock)
#   cooldown            the last switch request was less than STAYFLOW_GATE_COOLDOWN_SECONDS ago (default 60)
#   state_unreadable    the generated state is incomplete or does not name a live color
#   deploy_running      a deploy / switch / retire holds the deploy lock
#   watch_running       the 1 hour watch of the last deploy is RUNNING (its process is alive)
#   nginx_inconsistent  nginx does not really send visitors to the color the state names (or nginx is down)
#   already_live        the requested color already serves visitors
#   target_unhealthy    the requested color is not running healthy or does not answer readiness
#
# Output: ONE line of JSON on stdout: {"ok","result","code","message","from","to","live","time"}.
#   result: checked | switched | refused | failed | denied | status
# Every check/switch/denied is appended to $STATE_DIR/gate-actions.jsonl and published for Prometheus as
# stayflow_bluegreen_action_seconds in the textfile collector (the last 50, same shape as the existing central_ops_action
# audit); a switch request or a denial also goes to history.log, and a switch request is reported with notify.sh to the
# ops channel: who, when, from -> to, result. Nothing secret is read, logged or put on a command line here.
set -uo pipefail
umask 077

STATE_DIR="${STAYFLOW_STATE_DIR:-/srv/stayflow/state}"
DIR="${STAYFLOW_RELEASE_BACKEND_DIR:-/srv/stayflow/release/deployment/production/backend}"
METRICS="${STAYFLOW_GATE_METRICS:-/var/lib/observe-host/metrics/stayflow-bluegreen-actions.prom}"
COOLDOWN="${STAYFLOW_GATE_COOLDOWN_SECONDS:-60}"
SWITCH_TIMEOUT=150
export STAYFLOW_STATE_DIR="$STATE_DIR"
[[ "$COOLDOWN" =~ ^[0-9]{1,5}$ ]] || COOLDOWN=60

# --- The request: an exact shape or nothing ------------------------------------------------------------------------
CMD="${SSH_ORIGINAL_COMMAND:-$*}"
ACTION="" TO="" LOGIN="" UID_="" ROLE="" FROM="" LIVE=""
RE_DO='^(check|switch) (blue|green) ([A-Za-z0-9._@+-]{1,64}) ([0-9]{1,9})$'
RE_DENIED='^denied ([A-Za-z0-9._@+-]{1,64}) ([0-9]{1,9}) ([A-Za-z]{1,16})$'

json() {   # json <ok 0|1> <result> <code> <message>
  python3 -I -c '
import json, sys, time
ok, result, code, message, frm, to, live = sys.argv[1:8]
print(json.dumps({"ok": ok == "1", "result": result, "code": code, "message": message[:400], "from": frm, "to": to,
                  "live": live, "time": int(time.time())}, ensure_ascii=False))' \
    "$1" "$2" "$3" "$4" "$FROM" "$TO" "$LIVE"
}

if [[ "$CMD" == *$'\n'* ]]; then json 0 invalid invalid "Yêu cầu không hợp lệ"; exit 2; fi
if [ "$CMD" = status ]; then
  ACTION=status
elif [[ "$CMD" =~ $RE_DO ]]; then
  ACTION="${BASH_REMATCH[1]}" TO="${BASH_REMATCH[2]}" LOGIN="${BASH_REMATCH[3]}" UID_="${BASH_REMATCH[4]}"
elif [[ "$CMD" =~ $RE_DENIED ]]; then
  ACTION=denied LOGIN="${BASH_REMATCH[1]}" UID_="${BASH_REMATCH[2]}" ROLE="${BASH_REMATCH[3]}"
else
  json 0 invalid invalid "Yêu cầu không hợp lệ"; exit 2
fi

# --- Audit ---------------------------------------------------------------------------------------------------------
hist() {   # same columns as lib.sh history(): time, who, text
  [ -d "$STATE_DIR" ] || return 0
  printf '%s\t%s\t%s\n' "$(date '+%F %T')" "grafana:$LOGIN" "$*" >>"$STATE_DIR/history.log" 2>/dev/null || true
}

audit() {   # audit <result> <code> <message>  -> gate-actions.jsonl + the Prometheus textfile
  [ -d "$STATE_DIR" ] || return 0
  python3 -I - "$STATE_DIR/gate-actions.jsonl" "$METRICS" "$ACTION" "$LOGIN" "$UID_" "$FROM" "$TO" "$1" "$2" "$3" <<'PY' || true
import json, os, sys, time
journal, metrics, action, actor, actor_id, frm, to, result, code, message = sys.argv[1:11]
event = {"time": int(time.time()), "actor": actor, "actor_id": actor_id, "action": action, "from": frm, "to": to,
         "result": result, "code": code, "detail": message[:200]}
if os.path.exists(journal) and os.path.getsize(journal) > 2 * 1024 * 1024:
    os.replace(journal, journal + ".previous")
with open(journal, "a") as f:
    f.write(json.dumps(event, ensure_ascii=False) + "\n")
    f.flush()
    os.fsync(f.fileno())
os.chmod(journal, 0o600)
rows = [json.loads(line) for line in open(journal).read().splitlines()[-50:]]
def label(value):
    return str(value).replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ").replace("\t", " ")
lines = ["# HELP stayflow_bluegreen_action_seconds Grafana blue/green button: one sample per recent attempt (value = unix time).",
         "# TYPE stayflow_bluegreen_action_seconds gauge"]
for e in rows:
    labels = ",".join(f'{k}="{label(e[k])}"' for k in ("actor", "actor_id", "action", "from", "to", "result", "code", "detail"))
    lines.append(f'stayflow_bluegreen_action_seconds{{{labels},event="{e["time"]}"}} {e["time"]}')
tmp = metrics + ".tmp"
try:
    with open(tmp, "w") as f:
        f.write("\n".join(lines) + "\n")
    os.chmod(tmp, 0o644)
    os.replace(tmp, metrics)
except OSError:
    pass
PY
}

notify_switch() {   # notify_switch <level> <text>   (the existing notify.sh: same channel as watch/rollback)
  [ -f "$DIR/notify.sh" ] || return 0
  "$DIR/notify.sh" "$1" "$2" >/dev/null 2>&1 || true
}

finish() {   # finish <ok 0|1> <result> <code> <message>
  local ok="$1" result="$2" code="$3" message="$4" when level
  when=$(date '+%F %T')
  case "$ACTION" in
    status) ;;
    denied)
      audit "$result" "$code" "$message"
      hist "grafana-switch   DENIED ($code)   $message" ;;
    check)
      audit "$result" "$code" "$message" ;;
    switch)
      audit "$result" "$code" "$message"
      # switch.sh wrote its own history line when it ran; every other outcome is recorded here.
      case "$result" in switched|failed) ;; *) hist "grafana-switch   ${LIVE:-?} -> $TO   REFUSED ($code)   $message" ;; esac
      case "$result" in switched) level=info ;; failed) level=alert ;; *) level=warn ;; esac
      notify_switch "$level" "Chuyển màu từ Grafana: $LOGIN, lúc $when, ${LIVE:-?} -> $TO: $(
        case "$result" in switched) echo "THÀNH CÔNG" ;; failed) echo "THẤT BẠI" ;; *) echo "TỪ CHỐI" ;; esac). $message" ;;
  esac
  json "$ok" "$result" "$code" "$message"
  exit 0
}

# --- Denied: a record only -----------------------------------------------------------------------------------------
if [ "$ACTION" = denied ]; then
  finish 0 denied not_admin "Tài khoản $LOGIN có vai trò $ROLE, không phải Admin: không được dùng nút chuyển màu."
fi

# --- Is blue/green set up here? Decided BEFORE lib.sh is read: an old release has a lib.sh that knows nothing of it ---
if [ ! -f "$STATE_DIR/nginx/upstream.conf" ] || [ ! -f "$DIR/lib.sh" ] || [ ! -f "$DIR/switch.sh" ] \
   || [ ! -f "$DIR/notify.sh" ] || [ ! -f "$DIR/watch.sh" ]; then
  if [ "$ACTION" = status ]; then
    json 1 status not_enabled "Chưa bật blue/green trên máy chủ này"; exit 0
  fi
  finish 0 refused not_enabled "Chưa bật blue/green trên máy chủ này (chưa có state nginx blue/green): không có gì để chuyển."
fi
if ! ( . "$DIR/lib.sh" ) >/dev/null 2>&1; then
  finish 0 refused state_unreadable "Không đọc được cấu hình blue/green (lib.sh)."
fi
# shellcheck source=/dev/null
. "$DIR/lib.sh"

# One request at a time on this host. Status is read-only and does not wait for it.
if [ "$ACTION" != status ]; then
  exec 6>"$STATE_DIR/.gate.lock"
  flock -n 6 || finish 0 refused busy "Đang xử lý một yêu cầu chuyển màu khác. Đợi nó xong."
  if [ "$ACTION" = switch ]; then
    last=$(cat "$STATE_DIR/.gate.last-switch" 2>/dev/null || true)
    if [[ "$last" =~ ^[0-9]+$ ]] && [ $(($(date +%s) - last)) -lt "$COOLDOWN" ]; then
      finish 0 refused cooldown "Vừa có yêu cầu chuyển màu cách đây $(($(date +%s) - last)) giây. Đợi đủ ${COOLDOWN} giây rồi thử lại."
    fi
  fi
fi

up_() { echo "$1" | tr '[:lower:]' '[:upper:]'; }

# --- Read the state; nothing below changes anything until the switch call ---------------------------------------
LIVE=$( ( require_state && read_live && echo "$LIVE" ) 2>/dev/null || true )
case "$LIVE" in
  blue)  IDLE=green ;;
  green) IDLE=blue ;;
  *)
    LIVE=""
    if [ "$ACTION" = status ]; then json 1 status state_unreadable "Không đọc được màu đang phục vụ khách"; exit 0; fi
    finish 0 refused state_unreadable "Không đọc được màu đang phục vụ khách từ state blue/green. Không làm gì." ;;
esac
FROM="$LIVE"

if [ "$ACTION" = status ]; then
  python3 -I -c '
import json, sys, time
live, bs, bv, gs, gv, watch = sys.argv[1:7]
print(json.dumps({"ok": True, "result": "status", "code": "enabled", "live": live, "time": int(time.time()),
                  "colors": {"blue": {"state": bs, "version": bv}, "green": {"state": gs, "version": gv}},
                  "watch": watch, "message": "blue/green đã bật"}, ensure_ascii=False))' \
    "$LIVE" "$(state blue)" "$(version blue)" "$(state green)" "$(version green)" "$(watch_get STATUS)"
  exit 0
fi

# --- Guards (check and switch run the same ones) ---------------------------------------------------------------------
if [ -e "$LOCK" ] && ! ( exec 9<"$LOCK" && flock -n 9 ) 2>/dev/null; then
  finish 0 refused deploy_running "Đang có deploy/switch/retire chạy (khoá deploy đang bị giữ). Đợi nó xong."
fi
if [ "$(watch_get STATUS)" = RUNNING ] && watch_alive; then
  finish 0 refused watch_running "Watch 1 giờ sau deploy $(watch_get TAG) đang CHẠY (tới $(date -d "@$(watch_get DEADLINE)" '+%F %T' 2>/dev/null || echo '?')). Không chuyển màu tay lúc này."
fi
ACTUAL=$(actual_live)
if [ "$ACTUAL" != "$LIVE" ]; then
  finish 0 refused nginx_inconsistent "State ghi $(up_ "$LIVE") đang phục vụ khách nhưng nginx thực tế: $ACTUAL. Không nhất quán, xử lý tay (status.sh)."
fi
if [ "$TO" = "$LIVE" ]; then
  finish 0 refused already_live "$(up_ "$TO") đã là màu đang phục vụ khách: không chuyển gì."
fi
TO_STATE=$(state "$TO")
if [ "$TO_STATE" != healthy ]; then
  finish 0 refused target_unhealthy "$(up_ "$TO") đang $TO_STATE, không phải healthy. Không chuyển khách sang."
fi
if ! ready_probe "$TO"; then
  finish 0 refused target_unhealthy "$(up_ "$TO") chưa trả lời readiness (backend chưa sẵn sàng hoặc image cũ chưa có readiness). Không chuyển khách sang."
fi

if [ "$ACTION" = check ]; then
  finish 1 checked ready "Có thể chuyển khách từ $(up_ "$LIVE") sang $(up_ "$TO"). Chưa chuyển gì."
fi

# --- The switch: the existing script, with the guards of its own --------------------------------------------------------
date +%s >"$STATE_DIR/.gate.last-switch" 2>/dev/null || true
OUT=$(GITHUB_ACTOR="grafana:$LOGIN" NO_COLOR=1 timeout --foreground "$SWITCH_TIMEOUT" "$DIR/switch.sh" --yes --to "$TO" </dev/null 2>&1)
RC=$?
LAST=$(printf '%s\n' "$OUT" | sed 's/\x1b\[[0-9;]*m//g' | sed -E 's/^[[:space:]✘✔!]+//' | grep -v '^$' | tail -n 1 | cut -c1-240)
case "$RC" in
  0)   finish 1 switched ok "Đã chuyển khách từ $(up_ "$LIVE") sang $(up_ "$TO") (nginx thật đã xác nhận). ${LAST}" ;;
  3)   finish 0 refused already_live "$(up_ "$TO") đã là màu đang phục vụ khách (có người vừa chuyển): không chuyển gì." ;;
  75)  finish 0 refused deploy_running "Đang có deploy/switch/retire chạy (khoá deploy đang bị giữ). Đợi nó xong." ;;
  124) finish 0 failed switch_timeout "switch.sh quá ${SWITCH_TIMEOUT} giây và bị dừng (nó tự trả state cũ). Kiểm tra status.sh." ;;
  *)   finish 0 failed switch_failed "switch.sh từ chối hoặc thất bại, state cũ đã được trả lại: ${LAST}" ;;
esac
