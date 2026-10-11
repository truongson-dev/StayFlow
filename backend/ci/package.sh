#!/usr/bin/env bash
# Package the release image JAR without compiling tests: tests follow the source in their own job.
set -euo pipefail
cd "$(dirname "$0")/.."
./mvnw -B -ntp clean verify -Dmaven.test.skip=true
mkdir -p target/image
cp target/*.jar target/image/
