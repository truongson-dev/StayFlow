#!/usr/bin/env bash
# Package exactly the checked Next artifacts; publish only after all image scans pass.
set -euo pipefail
cd "$(dirname "$0")/../.."
reports="$PWD/test-results/ci/images"
mkdir -p "$reports"
apps=(pwa console)
tag="${SOURCE_SHA:?}-${GITHUB_RUN_ID:?}"
wait_all() {
  local failed=0 pid
  for pid in "$@"; do wait "$pid" || failed=1; done
  return "$failed"
}
case "${1:-}" in
  build)
    pids=()
    for app in "${apps[@]}"; do
      (
        bash tooling/ci/artifact.sh unpack "$app"
        # Public assets travel with the sealed standalone server.
        if [[ -d app/$app/public ]]; then
          mkdir -p "app/$app/.next/standalone/app/$app/public"
          cp -a "app/$app/public/." "app/$app/.next/standalone/app/$app/public/"
        fi
        docker build --pull --no-cache -f tooling/ci/next.Dockerfile --build-arg "APP=$app" -t "$FE_IMAGE_PREFIX-$app:$tag" .
        if [[ $app == console ]]; then
          python3 tooling/ci/console_asset_check.py "$FE_IMAGE_PREFIX-$app:$tag" --report "$reports/console-asset-check.json"
        fi
      ) > "$reports/$app-build.log" 2>&1 &
      pids+=("$!")
    done
    wait_all "${pids[@]}"
    ;;
  scan)
    cache="${RUNNER_TEMP:?}/trivy-cache"
    trivy image --cache-dir "$cache" --download-db-only --no-progress
    pids=()
    for app in "${apps[@]}"; do
      trivy image --cache-dir "$cache" --cache-backend memory --skip-db-update --scanners vuln --severity HIGH,CRITICAL \
        --exit-code 1 --timeout 15m --no-progress --format json --output "$reports/$app-cve.json" \
        "$FE_IMAGE_PREFIX-$app:$tag" &
      pids+=("$!")
      trivy image --cache-dir "$cache" --cache-backend memory --skip-db-update --format cyclonedx --timeout 15m \
        --output "$reports/$app-sbom.json" "$FE_IMAGE_PREFIX-$app:$tag" &
      pids+=("$!")
    done
    wait_all "${pids[@]}"
    ;;
  push)
    printf '%s' "${REGISTRY_TOKEN:?}" | docker login "$REGISTRY" -u "${REGISTRY_USER:?}" --password-stdin
    for app in "${apps[@]}"; do
      docker push "$FE_IMAGE_PREFIX-$app:$tag"
      docker image inspect "$FE_IMAGE_PREFIX-$app:$tag" --format '{{range .RepoDigests}}{{println .}}{{end}}' \
        | awk -v prefix="$FE_IMAGE_PREFIX-$app@sha256:" 'index($0,prefix)==1 {print}' > "$reports/$app.digest"
    done
    ;;
  cleanup)
    docker logout "${REGISTRY:-}" >/dev/null 2>&1 || true
    failed=0
    for app in "${apps[@]}"; do
      if docker image inspect "$FE_IMAGE_PREFIX-$app:$tag" >/dev/null 2>&1; then
        docker image rm "$FE_IMAGE_PREFIX-$app:$tag" || failed=1
      fi
    done
    exit "$failed"
    ;;
  *) echo 'Usage: image.sh build|scan|push|cleanup' >&2; exit 2 ;;
esac
