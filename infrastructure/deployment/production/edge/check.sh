#!/usr/bin/env bash
# check.sh [--host-dir /opt/nginx] — dry run of the NEW edge config. Run it BEFORE recreating or reloading prod-nginx.
#
#   sudo ./check.sh
#
# prod-nginx also serves flow.diid.vn and the other vhosts: a config it refuses to load takes all of them down at the
# next recreate. So the config the edge WOULD have is built in a scratch directory and tested with `nginx -t` in a
# throwaway container of the same image and the same mounts (nothing is started, nothing real is touched):
#
#   scratch conf.d = the host's conf.d (00-monitoring-log-format.conf, flow, web, ...) + the vhosts of this release
#                    (nginx/room.diid.vn.conf, nginx/admin.tailnet.conf, nginx/operator.diid.vn.conf)
#   nginx.conf, stream.d   from this release (edge/)
#   /etc/ssl/cloudflare, /var/www/html   the host's, read-only;  /var/log/nginx   an empty scratch directory
#   network   the one of the running prod-nginx (container:prod-nginx), so upstream host names resolve as they will
#
# Also fails when no host file defines `log_format diid_metrics`: room.diid.vn.conf and admin.tailnet.conf use it and
# nginx refuses to start without it. That file belongs to the host (monitoring), not to git.
# Exit codes: 0 the new config loads | 1 nginx -t refused it | 2 a prerequisite is missing (nothing was tested).
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PRODUCTION="$(cd "$DIR/.." && pwd)"
HOST_DIR=/opt/nginx
EDGE_CONTAINER="${EDGE_CONTAINER:-prod-nginx}"
# Vhosts of this release that the cutover installs next to the host's own.
RELEASE_VHOSTS=(room.diid.vn.conf admin.tailnet.conf operator.diid.vn.conf)
LOG_FORMAT=diid_metrics

die()  { echo "✘ $*" >&2; exit 2; }
fail() { echo "✘ $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --host-dir) [ $# -ge 2 ] || die "--host-dir thiếu giá trị"; HOST_DIR="$2"; shift ;;
    -h|--help) sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0"; exit 0 ;;
    *) die "Tham số lạ: $1  (xem --help)" ;;
  esac
  shift
done

[ -d "$HOST_DIR/conf.d" ] || die "Không đọc được $HOST_DIR/conf.d (chạy bằng sudo?)"
for f in "$DIR/nginx.conf" "${RELEASE_VHOSTS[@]/#/$PRODUCTION/nginx/}"; do
  [ -f "$f" ] || die "Thiếu $f trong release"
done

# The log format must come from a host file that this release does not replace.
if ! grep -qs "^[[:space:]]*log_format[[:space:]]\+$LOG_FORMAT[[:space:]]" "$HOST_DIR"/conf.d/*.conf; then
  die "Không file .conf nào trong $HOST_DIR/conf.d định nghĩa log_format $LOG_FORMAT (thường 00-monitoring-log-format.conf). Không recreate prod-nginx khi thiếu."
fi

# NGINX_IMAGE is pinned in the host's .env (the same one the edge Compose file reads).
IMAGE="${NGINX_IMAGE:-$(sed -n 's/^NGINX_IMAGE=//p' "$HOST_DIR/.env" 2>/dev/null | tail -n 1)}"
[ -n "$IMAGE" ] || die "Thiếu NGINX_IMAGE (biến môi trường hoặc $HOST_DIR/.env)"

SCRATCH=$(mktemp -d)
trap 'rm -rf "$SCRATCH"' EXIT
mkdir -p "$SCRATCH/conf.d" "$SCRATCH/stream.d" "$SCRATCH/log"
cp "$HOST_DIR"/conf.d/*.conf "$SCRATCH/conf.d/"
for v in "${RELEASE_VHOSTS[@]}"; do cp "$PRODUCTION/nginx/$v" "$SCRATCH/conf.d/$v"; done
cp "$DIR/nginx.conf" "$SCRATCH/nginx.conf"
cp "$DIR"/stream.d/*.conf "$SCRATCH/stream.d/"
chmod -R a+rX "$SCRATCH"
chmod a+rwx "$SCRATCH/log"

NETWORK=()
if [ "$(docker inspect -f '{{.State.Status}}' "$EDGE_CONTAINER" 2>/dev/null)" = running ]; then
  NETWORK=(--network "container:$EDGE_CONTAINER")
else
  echo "! $EDGE_CONTAINER không chạy: nginx -t chạy không có mạng của nó, tên host upstream có thể không resolve được." >&2
fi

echo "==> nginx -t trên cấu hình mới ($IMAGE)"
if timeout 120 docker run --rm "${NETWORK[@]}" \
     -v "$SCRATCH/nginx.conf:/etc/nginx/nginx.conf:ro" \
     -v "$SCRATCH/conf.d:/etc/nginx/conf.d:ro" \
     -v "$SCRATCH/stream.d:/etc/nginx/stream.d:ro" \
     -v /etc/ssl/cloudflare:/etc/ssl/cloudflare:ro \
     -v /var/www/html:/var/www/html:ro \
     -v "$SCRATCH/log:/var/log/nginx" \
     "$IMAGE" nginx -t; then
  echo "✔ Cấu hình edge mới hợp lệ. Có thể recreate/reload prod-nginx."
else
  fail "nginx từ chối cấu hình mới. KHÔNG recreate prod-nginx."
fi
