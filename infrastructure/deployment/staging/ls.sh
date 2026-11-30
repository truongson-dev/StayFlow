#!/usr/bin/env bash
# ls.sh — trang thai moi truong staging tren may test.
#
#   ./ls.sh
#
# Doc tu $STAGING_DIR/env, khong hoi Gitea: may test tu biet minh dang chay gi.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

tag=$(meta_value "$META_FILE" tag)
[ -n "$tag" ] || { info "Chưa có môi trường nào."; exit 0; }

st=$(env_state)
deploy_status=$(meta_value "$META_FILE" status)
[ -z "$deploy_status" ] || [ "$deploy_status" = ready ] || st="$deploy_status/$st"
case "$st" in
  healthy)         c=$G ;;
  starting)        c=$Y ;;
  stopped|missing) c=$D ;;
  *)               c=$R ;;
esac
printf '  %-13s %-10s %-18s %s\n' TAG COMMIT TRẠNG-THÁI NGƯỜI-TẠO
printf '  %-13s %-10s %s%-18s%s %s\n' "$tag" "$(meta_value "$META_FILE" sha | cut -c1-8)" \
  "$c" "$st" "$N" "$(meta_value "$META_FILE" actor)"
