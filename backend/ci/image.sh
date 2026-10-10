#!/usr/bin/env bash
# Operate on the exact release image archive. Workflow orders build/scan/push in one job.
set -euo pipefail
cd "$(dirname "$0")/../.."
# A release push publishes its own commit; a hotfix pull request publishes its head commit.
IMAGE_SHA="${SOURCE_SHA:?}"
# Run-specific tags prevent one rerun's cleanup from removing another rerun's output.
IMAGE_TAG="${IMAGE_SHA}-${GITHUB_RUN_ID:?}"
case "${1:-}" in
    build)
        [[ $IMAGE_SHA =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected a full source commit SHA' >&2; exit 2; }
        mkdir -p backend/target/image
        jars=(backend/target/image/*.jar)
        [[ ${#jars[@]} == 1 && -s ${jars[0]} ]] || { echo "Expected exactly one packaged JAR" >&2; exit 1; }
        if [[ ${jars[0]} != backend/target/image/backend.jar ]]; then
            mv "${jars[0]}" backend/target/image/backend.jar
        fi
        # Evidence records this hash; the JAR stays in this job.
        mkdir -p backend/target/ci-reports
        sha256sum backend/target/image/backend.jar | cut -d' ' -f1 > backend/target/ci-reports/jar-sha256.txt
        docker buildx build --pull --no-cache --target ci --file backend/Dockerfile \
          --label org.opencontainers.image.revision="$IMAGE_SHA" \
          --tag "$IMAGE_REPOSITORY:$IMAGE_TAG" \
          --output "type=docker,dest=$RUNNER_TEMP/backend-image.tar" backend
        ;;
    scan)
        archive="$RUNNER_TEMP/backend-image.tar"
        reports=backend/target/ci-reports
        mkdir -p "$reports"
        cache="${RUNNER_TEMP:?}/trivy-cache"
        # Download once before starting concurrent readers. Memory scan caches avoid the
        # BoltDB writer lock and do not duplicate the large vulnerability/Java databases.
        trivy image --cache-dir "$cache" --download-db-only --no-progress --timeout 15m
        trivy image --cache-dir "$cache" --download-java-db-only --no-progress --timeout 15m
        common=(--input "$archive" --cache-dir "$cache" --cache-backend memory
            --skip-db-update --skip-java-db-update --no-progress)
        trivy image "${common[@]}" \
            --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --timeout 15m \
            --format json --output "$reports/image-cve.json" &
        cve_pid=$!
        trivy image "${common[@]}" \
            --format cyclonedx --timeout 15m --output "$reports/sbom.cdx.json" &
        sbom_pid=$!
        trap 'kill "$cve_pid" "$sbom_pid" 2>/dev/null || true' EXIT
        cve_status=0
        sbom_status=0
        wait "$cve_pid" || cve_status=$?
        wait "$sbom_pid" || sbom_status=$?
        trap - EXIT
        printf 'Image CVE status: %s; SBOM status: %s\n' "$cve_status" "$sbom_status"
        [[ $cve_status == 0 && $sbom_status == 0 ]]
        ;;
    push)
        docker load --input "$RUNNER_TEMP/backend-image.tar"
        echo "$REGISTRY_TOKEN" | docker login "$REGISTRY" -u "$REGISTRY_USER" --password-stdin
        docker push "$IMAGE_REPOSITORY:$IMAGE_TAG"
        # Resolve the pushed manifest once; publication records use this digest.
        docker image inspect "$IMAGE_REPOSITORY:$IMAGE_TAG" --format '{{json .RepoDigests}}' \
            > backend/target/ci-reports/repo-digests.json
        python3 backend/ci/evidence.py write-image-digest
        ;;
    cleanup)
        docker logout "$REGISTRY" || true
        cleanup_status=0
        if docker image inspect "$IMAGE_REPOSITORY:$IMAGE_TAG" >/dev/null 2>&1; then
            docker image rm "$IMAGE_REPOSITORY:$IMAGE_TAG" || cleanup_status=$?
        fi
        rm -rf "$RUNNER_TEMP/backend-docker"
        rm -f "$RUNNER_TEMP/backend-image.tar"
        exit "$cleanup_status"
        ;;
    tag)
        echo "tag=$IMAGE_TAG" >> "$GITHUB_OUTPUT"
        ;;
    cleanup-auth)
        rm -rf "$RUNNER_TEMP/backend-docker"
        ;;
    *) echo "Usage: image.sh build|scan|push|cleanup|tag|cleanup-auth" >&2; exit 2 ;;
esac
