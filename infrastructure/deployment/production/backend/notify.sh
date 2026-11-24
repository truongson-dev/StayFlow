#!/usr/bin/env bash
# notify.sh <level> <message...>   level: info | warn | alert
#
# Reports a deploy/switch/rollback event to Telegram. NEVER blocks and NEVER fails: it always exits 0.
#   - BG_TELEGRAM_BOT_TOKEN and BG_TELEGRAM_CHAT_ID come from $STATE_DIR/.env (host state, never git).
#     Missing = the message goes to $STATE_DIR/notify.log only.
#   - The token travels on a curl config read from stdin: never in argv, never in a log, never in the environment.
#   - BG_NOTIFY_DRY_RUN=1 never calls the network (rehearsal): the message goes to notify.log only.
#   - BG_NOTIFY_API overrides https://api.telegram.org (a local stub in tests/rehearsal).
# Every message is also appended to notify.log with the delivery result, so a missed Telegram is still on the host.
set -uo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

level="${1:-info}"; shift || true
text="$*"
[ -n "$text" ] || exit 0
case "$level" in info|warn|alert) ;; *) level=info ;; esac
prefix=""
[ "$level" = warn ] && prefix="[WARN] "
[ "$level" = alert ] && prefix="[ALERT] "
# Telegram caps a message at 4096 characters.
text="${prefix}[$BG_PREFIX] ${text:0:3500}"

log() { printf '%s\t%s\t%s\n' "$(date '+%F %T')" "$1" "${text//$'\n'/ | }" >>"$NOTIFY_LOG" 2>/dev/null || true; }

token=$(env_value BG_TELEGRAM_BOT_TOKEN)
chat=$(env_value BG_TELEGRAM_CHAT_ID)
if [ "${BG_NOTIFY_DRY_RUN:-0}" = 1 ]; then log "dry-run"; exit 0; fi
if [ -z "$token" ] || [ -z "$chat" ]; then log "not-sent(no Telegram config)"; exit 0; fi
# The token goes into a URL path and the chat id into a form field: refuse anything that is not their plain syntax.
if [[ ! "$token" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || [[ ! "$chat" =~ ^-?[0-9]+$ ]]; then log "not-sent(bad Telegram config)"; exit 0; fi

api="${BG_NOTIFY_API:-https://api.telegram.org}"
# curl config strings: escape backslash, quote and newline.
esc="${text//\\/\\\\}"; esc="${esc//\"/\\\"}"; esc="${esc//$'\n'/\\n}"
if printf 'url = "%s/bot%s/sendMessage"\ndata-urlencode = "chat_id=%s"\ndata-urlencode = "text=%s"\n' "$api" "$token" "$chat" "$esc" \
   | curl -sS -o /dev/null --fail --max-time 10 -K - >/dev/null 2>&1; then
  log "sent"
else
  log "send-failed"
fi
exit 0
