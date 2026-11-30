#!/usr/bin/env bash
# Fixture preparation and standalone suite entrypoints; e2e.mjs owns the CI lifecycle.
set -euo pipefail
cd "$(dirname "$0")/../.."
suite="${SUITE:?smoke or full}"
[[ $suite == smoke || $suite == full ]] || exit 2
mkdir -p test-results/ci ../artifacts/notification-verification
export FE_BROWSER_REPORT_DIR="$PWD/test-results/ci/browser"
case "${1:-}" in
  prepare)
    # Docker's layer cache avoids downloads on subsequent runs; no floating tags.
    for image in $(node -e 'const c=require("./tooling/ci/config.json");console.log([c.postgresImage,c.mailpitImage,c.livekitImage].join(" "))'); do
      docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
    done
    ;;
  pwa)
    node tooling/ci/check.mjs browser-version
    export FE_PWA_PREBUILT=1 FE_CHECKIN_BROWSER_TEST=1
    NEXT_PUBLIC_BASE_PATH=$(node -p 'require("./tooling/ci/config.json").basePaths.pwa')
    export NEXT_PUBLIC_BASE_PATH
    if [[ -f /.dockerenv && -z ${FE_DOCKER_NAMESPACE:-} ]]; then
      export FE_DOCKER_NAMESPACE="$(hostname)"
      docker inspect --type container "$FE_DOCKER_NAMESPACE" >/dev/null
    fi
    test_file=tooling/verification/pwa-smoke-live.test.ts
    [[ $suite != full ]] || test_file=tooling/verification/pwa-live.test.ts
    node tooling/verification/run-headless-live.mjs "$test_file" tooling/verification/checkin-declaration-browser.test.mjs \
      tooling/verification/citizen-camera-browser.test.mjs \
      tooling/verification/hotel-qr-browser.test.mjs \
      --fileParallelism=false \
      --reporter=default --reporter=json --outputFile.json=test-results/ci/pwa.json
    node tooling/ci/check.mjs report test-results/ci/pwa.json
    ;;
  extension)
    node tooling/ci/check.mjs browser-version
    node tooling/ci/run-tests.mjs component-extension
    ;;
  *) echo 'Usage: e2e.sh prepare|pwa|extension' >&2; exit 2 ;;
esac
