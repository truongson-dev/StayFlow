#!/usr/bin/env bash
# Preserve checked build outputs, including symlinks, as one archive per app.
set -euo pipefail
cd "$(dirname "$0")/../.."
app="${2:?app required}"
case "$app" in
  pwa|console) output=.next ;;
  extension) output=.output ;;
  mobile) output=dist ;;
  *) exit 2 ;;
esac
archive="test-results/builds/$app.tar.gz"
case "${1:-}" in
  pack)
    test -d "app/$app/$output"
    mkdir -p test-results/builds
    tar --exclude="$output/cache" -czf "$archive" -C "app/$app" "$output"
    ;;
  unpack)
    test -f "$archive"
    mkdir -p "app/$app"
    tar -xzf "$archive" -C "app/$app"
    ;;
  *) echo 'Usage: artifact.sh pack|unpack APP' >&2; exit 2 ;;
esac
