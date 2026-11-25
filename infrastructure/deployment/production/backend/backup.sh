#!/usr/bin/env bash
# backup.sh [label]    e.g. ./backup.sh before-4f1993186275
#
# Verified logical backup of the production database into $STATE_DIR/backups/:
#   pg_dump -Fc  ->  <name>.dump.part  ->  sha256  ->  pg_restore --list  ->  mv to <name>.dump  (+ <name>.dump.sha256)
# Any failing step removes the partial file and exits non-zero: bg.sh stops the deploy before it touches a color.
# A dump that cannot be listed by pg_restore, or is empty, is never kept as a backup.
#
# bg.sh runs it before every deploy: the new color's Flyway migrates the shared database and a switch back does NOT
# undo the schema. Keeps BACKUP_KEEP newest dumps (default 10). Restore: infrastructure/deployment/production/README.md.
set -euo pipefail

LABEL="${1:-manual}"
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
require_state

case "$LABEL" in
  *[!A-Za-z0-9._-]*) die "Nhãn chỉ gồm chữ, số, . _ -: $LABEL" ;;
esac

USER_NAME=$(env_value POSTGRES_USER)
DB_NAME=$(env_value POSTGRES_DB)
[ -n "$USER_NAME" ] && [ -n "$DB_NAME" ] || die "Thiếu POSTGRES_USER/POSTGRES_DB trong $STATE_DIR/.env"
[ "$(docker inspect -f '{{.State.Health.Status}}' "$DB" 2>/dev/null)" = healthy ] \
  || die "$DB không healthy. Không backup được."

BACKUPS="$STATE_DIR/backups"
mkdir -p "$BACKUPS"
chmod 700 "$BACKUPS"
OUT="$BACKUPS/$(date '+%Y%m%d-%H%M%S')-$LABEL.dump"

fail() {
  rm -f "$OUT.part"
  history "backup   $LABEL   FAIL ($1)"
  die "Backup lỗi: $1. Không giữ file dở."
}

umask 077
timeout 900 docker exec "$DB" pg_dump -U "$USER_NAME" -d "$DB_NAME" -Fc > "$OUT.part" || fail "pg_dump"
[ -s "$OUT.part" ] || fail "file dump rỗng"
SUM=$(sha256sum "$OUT.part" | cut -d' ' -f1)
[[ "$SUM" =~ ^[0-9a-f]{64}$ ]] || fail "sha256"
# The catalogue must be readable by pg_restore: a truncated or corrupt dump fails here.
timeout 300 docker exec -i "$DB" pg_restore --list < "$OUT.part" > /dev/null || fail "pg_restore --list"

mv "$OUT.part" "$OUT"
printf '%s  %s\n' "$SUM" "$(basename "$OUT")" > "$OUT.sha256"

KEEP="${BACKUP_KEEP:-10}"
# Names start with the time, so name order is time order.
find "$BACKUPS" -maxdepth 1 -name '*.dump' -printf '%f\n' | sort -r | tail -n +"$((KEEP + 1))" \
  | while read -r old; do rm -f "$BACKUPS/$old" "$BACKUPS/$old.sha256"; done

history "backup   $LABEL   ok   ($(du -h "$OUT" | cut -f1), sha256 ${SUM:0:12})"
ok "Đã backup và kiểm tra: $OUT"
