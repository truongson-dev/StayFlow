#!/usr/bin/env bash
# Staging extension: WXT build for the fixed staging backend, zipped flat (manifest.json at the root).
set -euo pipefail
cd "$(dirname "$0")/../../.."
: "${WXT_API_BASE_URL:?run through artifacts.py run extension}"
: "${WXT_CONSOLE_URL:?run through artifacts.py run extension}"
rm -rf app/extension/.output
pnpm --filter @repo/extension build
python3 tooling/ci/release/artifacts.py zip-extension app/extension/.output/chrome-mv3 test-results/release/extension.zip
rm -rf app/extension/.output
