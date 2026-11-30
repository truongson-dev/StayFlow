#!/usr/bin/env bash
# CI-only tool bootstrap. Versions and checksums are reviewed together here.
set -euo pipefail
# Multiple tools are still installed in this step so GITHUB_PATH applies afterwards.
if (( $# > 1 )); then
    for requested_tool in "$@"; do bash "$0" "$requested_tool"; done
    exit 0
fi
tool=${1:?Usage: install-tool.sh ktlint|trivy|gitleaks|docker}
[[ $(uname -m) == x86_64 ]] || { echo 'CI tools require a Linux x86_64 runner' >&2; exit 1; }
destination="${RUNNER_TEMP:?}/backend-tools"
mkdir -p "$destination"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

download() {
    # Actions restores archives into a job-private RUNNER_TOOL_CACHE.
    # Content-addressed archives remain checksum-verified on every cache hit.
    local cached="${RUNNER_TOOL_CACHE:-$RUNNER_TEMP}/backend-ci-downloads/$2"
    local prepared="/opt/stayflow-ci/backend-ci-downloads/$2"
    if [[ -f $prepared ]] && printf '%s  %s\n' "$2" "$prepared" | sha256sum --check --status; then
        cp "$prepared" "$scratch/download"
        # Populate the portable archive cache even when this job image has the tool baked in.
        if [[ $prepared != "$cached" ]]; then
            mkdir -p "$(dirname "$cached")"
            cp "$prepared" "$cached"
        fi
        return
    fi
    if [[ -f $cached ]] && printf '%s  %s\n' "$2" "$cached" | sha256sum --check --status; then
        cp "$cached" "$scratch/download"
        return
    fi
    curl --fail --silent --show-error --location --retry 3 "$1" -o "$scratch/download"
    printf '%s  %s\n' "$2" "$scratch/download" | sha256sum --check --status
    mkdir -p "$(dirname "$cached")"
    local staging
    staging=$(mktemp "${cached}.XXXXXX")
    cp "$scratch/download" "$staging"
    mv "$staging" "$cached"
}

case "$tool" in
    ktlint)
        download 'https://github.com/pinterest/ktlint/releases/download/1.8.0/ktlint' \
            'a3fd620207d5c40da6ca789b95e7f823c54e854b7fade7f613e91096a3706d75'
        install -m 755 "$scratch/download" "$destination/ktlint"
        ;;
    trivy)
        download 'https://github.com/aquasecurity/trivy/releases/download/v0.74.0/trivy_0.74.0_Linux-64bit.tar.gz' \
            '2ae6fe3ee734b7fdf11335663e18c75ea12dccc76062f09f164a3b0f8be4371a'
        tar -xzf "$scratch/download" -C "$scratch" trivy
        install -m 755 "$scratch/trivy" "$destination/trivy"
        ;;
    gitleaks)
        download 'https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz' \
            '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb'
        tar -xzf "$scratch/download" -C "$scratch" gitleaks
        install -m 755 "$scratch/gitleaks" "$destination/gitleaks"
        ;;
    docker)
        download 'https://download.docker.com/linux/static/stable/x86_64/docker-28.5.2.tgz' \
            'ea90cfd12e1eeb12aa1c971741adb8bd4ed88e2a574eaac13f5029a1dbc6300d'
        tar -xzf "$scratch/download" -C "$scratch" docker/docker
        install -m 755 "$scratch/docker/docker" "$destination/docker"
        # An isolated client config avoids sharing credentials across concurrent jobs.
        export DOCKER_CONFIG="${RUNNER_TEMP}/backend-docker"
        mkdir -p "$DOCKER_CONFIG/cli-plugins"
        download 'https://github.com/docker/buildx/releases/download/v0.29.1/buildx-v0.29.1.linux-amd64' \
            '7d2d7d6d4680aa349614965aaa33ccec43f1a9a21e908a5ce4cb6adfa5ad5141'
        install -m 755 "$scratch/download" "$DOCKER_CONFIG/cli-plugins/docker-buildx"
        printf 'DOCKER_CONFIG=%s\n' "$DOCKER_CONFIG" >> "${GITHUB_ENV:?}"
        ;;
    *) echo "Unknown CI tool: $tool" >&2; exit 2 ;;
esac
printf '%s\n' "$destination" >> "${GITHUB_PATH:?}"
