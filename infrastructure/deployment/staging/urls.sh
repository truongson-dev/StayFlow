#!/usr/bin/env bash
# urls.sh — in dia chi co dinh cua staging, dang key=value cho CI.
#
#   ./urls.sh
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

# api_url: origin extension/app mobile goi (`/api/...`); release CI build san vao app.
echo "api_url=$(api_url)"
echo "guest_url=$(guest_url)"
echo "console_url=$(console_url)/login"
echo "index_url=$(port_url "$INDEX_PORT")"
echo "mailpit_url=$(port_url "$MAILPIT_UI_PORT")"
