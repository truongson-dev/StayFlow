#!/usr/bin/env bash
# down.sh — xoa SACH moi truong staging: container, volume (DB, media), cau hinh, file tai ve.
#
#   ./down.sh                 # xoa moi truong dang chay
#   ./down.sh v0.1.6-rc.1     # chi xoa neu dang chay dung tag nay (workflow "Staging down")
#
# Xoa la xoa that, ke ca DB. Day la lenh duy nhat de wipe; rc moi giu du lieu.
# Index va Mailpit dung chung thi giu nguyen.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

WANT="${1:-}"
[ -z "$WANT" ] || require_tag "$WANT"
take_lock
docker info >/dev/null || die "Docker chưa sẵn sàng"
current=$(meta_value "$META_FILE" tag)
if [ -n "$WANT" ] && [ -d "$ENV_DIR" ] && [ "$current" != "$WANT" ]; then
  info "Staging đang chạy ${current:-không rõ tag}, không phải $WANT; không xoá gì"
  exit 0
fi
remove_legacy_environments
delete_environment
refresh_index
prune_images
