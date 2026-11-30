#!/usr/bin/env bash
# Reuse the tool image; cache misses pull reviewed bytes, never rebuild tools.
set -euo pipefail
config="$(dirname "$0")/config.json"
image=$(node -e '
  const image = require(process.argv[1]).androidImage;
  if (!/^[^\s@]+@sha256:[a-f0-9]{64}$/.test(image ?? ""))
    throw new Error("Android toolchain must be pinned by registry digest");
  process.stdout.write(image);
' "$(realpath "$config")")
if docker image inspect "$image" >/dev/null 2>&1; then
  echo 'Android toolchain cache hit'
  exit 0
fi

auth_dir=$(mktemp -d)
trap 'rm -rf "$auth_dir"' EXIT
printf '%s' "${REGISTRY_TOKEN:?Missing registry token}" |
  docker --config "$auth_dir" login "${image%%/*}" \
    --username "${REGISTRY_USER:?Missing registry user}" --password-stdin
docker --config "$auth_dir" pull "$image"
