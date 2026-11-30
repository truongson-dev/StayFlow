#!/usr/bin/env bash
# Build the exact repository-pinned Maven ZIP, including on browser images without unzip.
set -euo pipefail
cd "$(dirname "$0")/../../.."
if [[ ${CI_BACKEND_REUSE:-false} == true ]]; then
    if python3 backend/ci/consume_compiled.py; then
        exit 0
    else
        result=$?
        # Only an explicit skipped producer plan or standalone dispatch permits a local build.
        [[ $result == 10 ]] || exit "$result"
    fi
fi
# Match the backend verification job when a frontend-only PR has no compiled producer.
# FE_REMOTE_CACHE is set only by the test-server lease (infrastructure/ci/runner/frontend-worker.py): 32 cores, 60 GB.
# srv has RAM to spare but 8 shared vCPUs that throttle under sustained load: more heap, same CPU cap.
# Single-module POM, so Maven -T would add nothing.
if [[ -n ${FE_REMOTE_CACHE:-} ]]; then
    export MAVEN_OPTS='-Xmx6g -XX:ActiveProcessorCount=16'
else
    export MAVEN_OPTS='-Xmx2g -XX:ActiveProcessorCount=2'
fi
if command -v unzip >/dev/null; then
    backend/mvnw -f backend/pom.xml -B -ntp -Dmaven.test.skip=true package
    exit
fi
# mvnw switches to tar.gz without unzip, but the repo checksum is for ZIP.
# Use the installed JDK's jar extractor; never disable integrity validation.
properties=backend/.mvn/wrapper/maven-wrapper.properties
url=$(sed -n 's/^distributionUrl=//p' "$properties")
checksum=$(sed -n 's/^distributionSha256Sum=//p' "$properties")
[[ $url == https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/*/*-bin.zip ]]
[[ $checksum =~ ^[a-f0-9]{64}$ ]]
archive="${RUNNER_TOOL_CACHE:-${RUNNER_TEMP:?}}/frontend-maven/$checksum.zip"
mkdir -p "$(dirname "$archive")"
scratch=$(mktemp -d)
staging=''
trap 'rm -rf "$scratch"; if [[ -n $staging ]]; then rm -f "$staging"; fi' EXIT
if ! [[ -f $archive ]] || ! printf '%s  %s\n' "$checksum" "$archive" | sha256sum --check --status; then
    curl --fail --silent --show-error --location --retry 3 "$url" -o "$scratch/maven.zip"
    printf '%s  %s\n' "$checksum" "$scratch/maven.zip" | sha256sum --check --status
    # An atomic rename prevents another job from reading a partial archive.
    staging=$(mktemp "${archive}.XXXXXX")
    cp "$scratch/maven.zip" "$staging"
    mv "$staging" "$archive"
fi
(cd "$scratch" && "${JAVA_HOME:?}/bin/jar" xf "$archive")
maven=$(find "$scratch" -path '*/bin/mvn' -type f)
[[ -f $maven ]]
bash "$maven" -f "$PWD/backend/pom.xml" -B -ntp -Dmaven.test.skip=true package
