#!/usr/bin/env bash
# Cache package archives, not the disposable job's dpkg database or system directories.
set -euo pipefail
if command -v ssh >/dev/null && command -v scp >/dev/null && python3 -c 'import defusedxml.ElementTree' 2>/dev/null; then
  exit 0
fi
packages="${RUNNER_TEMP:?}/waydroid-packages"
mkdir -p "$packages"
if [[ ! -f $packages/complete ]]; then
  apt-get update -qq
  apt-get -o "Dir::Cache::archives=$packages" --download-only install -y --no-install-recommends openssh-client python3-defusedxml
fi
# Explicit local archives work even when the fresh container has no apt indexes.
shopt -s nullglob
archives=("$packages"/*.deb)
(( ${#archives[@]} )) || { echo 'Missing cached Android transport packages' >&2; exit 1; }
dpkg --install "${archives[@]}"
command -v ssh
command -v scp
python3 -c 'import defusedxml.ElementTree'
touch "$packages/complete"
