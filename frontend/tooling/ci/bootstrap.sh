#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# Let the runner advertise cached objects when negotiating its next fetch.
# Keep one named tip in the cached .git; checkout still selects the requested SHA.
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  git update-ref refs/ci-cache/source HEAD
fi
corepack enable
# packageManager in package.json chooses pnpm; never upgrade it implicitly.
pnpm --version
# pnpm can choose a workspace-local store on mounted runner filesystems.
# Let the cache action use the actual path instead of assuming a home directory.
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  printf 'store-path=%s\n' "$(pnpm store path)" >> "$GITHUB_OUTPUT"
fi
