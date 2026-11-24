#!/usr/bin/env bash
# errors.sh [--since <epoch|"N hours ago">] [-n <count>]   e.g. ./errors.sh --since "2 hours ago" -n 20
#
# Prints how many backend requests went through the private nginx and the first <count> (default 5) answered 5xx:
#   time status METHOD path upstream_status        (no query string, header or body: the log holds none)
# Default window: the last hour, or since the last switch while a watch exists. Read-only.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

SINCE="" COUNT=5
while [ $# -gt 0 ]; do
  case "$1" in
    --since) [ $# -ge 2 ] || die "--since thiếu giá trị"; SINCE="$2"; shift ;;
    -n) [ $# -ge 2 ] || die "-n thiếu giá trị"; COUNT="$2"; shift ;;
    -h|--help) sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0"; exit 0 ;;
    *) die "Tham số lạ: $1  (xem --help)" ;;
  esac
  shift
done
[[ "$COUNT" =~ ^[0-9]{1,3}$ ]] || die "-n phải là số"
if [ -z "$SINCE" ]; then
  SINCE=$(watch_get SWITCHED_AT)
  [[ "$SINCE" =~ ^[0-9]+$ ]] || SINCE="1 hour ago"
fi
if [[ "$SINCE" =~ ^[0-9]+$ ]]; then EPOCH="$SINCE"; else EPOCH=$(date -d "$SINCE" +%s 2>/dev/null) || die "Không hiểu --since: $SINCE"; fi

docker logs --since "$EPOCH" "$NGINX" 2>&1 | python3 "$DIR/logstats.py" --since "$EPOCH" --limit "$COUNT"
