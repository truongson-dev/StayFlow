#!/usr/bin/env bash
# Independent blocking scans; no suppression of tool/network errors.
set -euo pipefail
cd "$(dirname "$0")/../.."
reports="$PWD/test-results/ci"
mkdir -p "$reports"
case "${1:-}" in
  secrets)
    gitleaks git .. --gitleaks-ignore-path ../.gitleaksignore --log-opts=--all --redact=100 --exit-code=1 \
      --report-format=json --report-path="$reports/gitleaks.json"
    ;;
  sast)
    # Bound workers on shared runners so rule analysis gets CPU within the timeout.
    semgrep scan --jobs 2 --timeout 60 --config p/typescript --config p/javascript --config p/security-audit \
      --error --strict --metrics=off --disable-version-check \
      --exclude node_modules --exclude .next --exclude .output --exclude dist \
      --json-output="$reports/semgrep.json" app packages tooling
    ;;
  dependencies)
    # pnpm audit understands the workspace lockfile; include development dependencies.
    status=0
    pnpm audit --json > "$reports/dependencies.json" || status=$?
    (( status <= 1 )) || exit "$status"
    node tooling/ci/audit.mjs "$reports/dependencies.json"
    ;;
  cve-db)
    # Save a successful advisory download before findings fail the scan job.
    trivy image --cache-dir "${RUNNER_TEMP:?}/trivy-cache" --download-db-only \
      --timeout 15m --no-progress
    ;;
  cve)
    # Same reviewed exceptions as `dependencies`; Trivy drops each one after its `until` date.
    node -e 'for (const e of require("./tooling/ci/cve-exceptions.json")) for (const id of e.ids) console.log(`${id} exp:${e.until}`)' \
      > "$reports/trivyignore"
    trivy fs --cache-dir "${RUNNER_TEMP:?}/trivy-cache" --scanners vuln --ignorefile "$reports/trivyignore" \
      --severity HIGH,CRITICAL --include-dev-deps --exit-code 1 --timeout 15m --no-progress \
      --skip-dirs node_modules --skip-dirs app --skip-dirs packages \
      --format json --output "$reports/cve.json" .
    ;;
  *) echo 'Usage: scan.sh secrets|sast|dependencies|cve-db|cve' >&2; exit 2 ;;
esac
