#!/usr/bin/env bash
# Run one source/application check. Workflow jobs control parallelism and reports.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
    lint)
        python3 backend/ci/migrations.py check
        cd backend
        mkdir -p target/ci-reports
        ktlint 'src/**/*.kt' --reporter=plain --reporter=checkstyle,output=target/ci-reports/ktlint.xml
        ;;
    secrets)
        mkdir -p backend/target/ci-reports
        gitleaks git . --log-opts='--all' \
          --redact=100 --exit-code=1 --report-format=json \
          --report-path=backend/target/ci-reports/gitleaks.json
        ;;
    sast)
        mkdir -p backend/target/ci-reports
        semgrep scan --config p/kotlin --config p/security-audit \
          --error --strict --metrics=off --disable-version-check \
          --json-output=backend/target/ci-reports/semgrep.json backend/src/main
        ;;
    dependencies-update)
        trivy image --cache-dir "${RUNNER_TEMP:?}/trivy-cache" --download-db-only --no-progress
        trivy image --cache-dir "$RUNNER_TEMP/trivy-cache" --download-java-db-only --no-progress
        ;;
    dependencies)
        : "${RUNNER_TEMP:?}"
        mkdir -p backend/target/ci-reports
        # Maven resolves test + provided + runtime and transitive artifacts. Scanning pom.xml
        # directly would omit test/provided scopes. Repository layout prevents name collisions.
        rm -rf backend/target/dependency-scan
        backend/mvnw -f backend/pom.xml -B -ntp org.apache.maven.plugins:maven-dependency-plugin:3.9.0:copy-dependencies \
          -DincludeScope=test -DexcludeTransitive=false -Dmdep.useRepositoryLayout=true \
          -DoutputDirectory=target/dependency-scan
        if ! find backend/target/dependency-scan -type f -name '*.jar' -print -quit | grep -q .; then
            echo 'No resolved dependency JARs to scan' >&2
            exit 1
        fi
        trivy rootfs --cache-dir "${RUNNER_TEMP:?}/trivy-cache" --pkg-types library --scanners vuln \
          --severity HIGH,CRITICAL --exit-code 1 --list-all-pkgs \
          --timeout 15m --no-progress --format json --output backend/target/ci-reports/dependency-cve.json \
          backend/target/dependency-scan
        ;;
    cve)
        mkdir -p backend/target/ci-reports
        # rootfs analyzes JAR binaries; fs analyzes source manifests and skips JARs.
        trivy rootfs --cache-dir "$RUNNER_TEMP/trivy-cache" --pkg-types library --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
          --timeout 15m --no-progress --format json --output backend/target/ci-reports/application-cve.json \
          backend/target/scan
        ;;
    cache-key)
        echo "day=$(date -u +%Y-%m-%d)" >> "$GITHUB_OUTPUT"
        echo "window=$(( $(date -u +%s) / 14400 ))" >> "$GITHUB_OUTPUT"
        ;;
    *) echo "Usage: scan.sh lint|secrets|sast|dependencies|dependencies-update|cve|cache-key" >&2; exit 2 ;;
esac
