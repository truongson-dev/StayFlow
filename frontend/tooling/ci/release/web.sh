#!/usr/bin/env bash
# One production-input image per web app (staging and production run the same digest).
# Build inputs come from artifacts.py run; publication happens only after both scans pass.
set -euo pipefail
cd "$(dirname "$0")/../../.."
reports="$PWD/test-results/ci/images"
command="${1:-}" app="${2:-}"
[[ $app =~ ^(pwa|console)$ ]] || { echo 'Usage: web.sh build|scan|push|cleanup pwa|console' >&2; exit 2; }
image="${FE_IMAGE_PREFIX:?}-$app:build-${RELEASE_FINGERPRINT:?}"
mkdir -p "$reports"
case "$command" in
  build)
    rm -rf "app/$app/.next"
    pnpm --filter "@repo/$app" build
    # Public assets belong beside the traced server, as in image.sh.
    if [[ -d app/$app/public ]]; then
      mkdir -p "app/$app/.next/standalone/app/$app/public"
      cp -a "app/$app/public/." "app/$app/.next/standalone/app/$app/public/"
    fi
    docker build --pull --no-cache -f tooling/ci/next.Dockerfile \
      --build-arg "APP=$app" -t "$image" .
    if [[ $app == console ]]; then
      python3 tooling/ci/console_asset_check.py "$image" --report "$reports/console-asset-check.json"
    fi
    ;;
  scan)
    cache="${RUNNER_TEMP:?}/trivy-cache"
    trivy image --cache-dir "$cache" --download-db-only --no-progress
    trivy image --cache-dir "$cache" --cache-backend memory --skip-db-update --scanners vuln --severity HIGH,CRITICAL \
      --exit-code 1 --timeout 15m --no-progress --format json --output "$reports/$app-cve.json" "$image"
    trivy image --cache-dir "$cache" --cache-backend memory --skip-db-update --format cyclonedx --timeout 15m \
      --output "$reports/$app-sbom.json" "$image"
    ;;
  push)
    printf '%s' "${REGISTRY_TOKEN:?}" | docker login "$REGISTRY" -u "${REGISTRY_USER:?}" --password-stdin
    docker push "$image"
    docker image inspect "$image" --format '{{range .RepoDigests}}{{println .}}{{end}}' \
      | awk -v prefix="$FE_IMAGE_PREFIX-$app@sha256:" 'index($0,prefix)==1 {print}' > "$reports/$app.digest"
    [[ -s $reports/$app.digest ]]
    ;;
  cleanup)
    if docker image inspect "$image" >/dev/null 2>&1; then docker image rm "$image"; fi
    rm -rf "app/$app/.next"
    ;;
  *) echo 'Usage: web.sh build|scan|push|cleanup pwa|console' >&2; exit 2 ;;
esac
