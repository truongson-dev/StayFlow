#!/usr/bin/env bash
# Compile once and share the classes with parallel test workers.
set -euo pipefail
cd "$(dirname "$0")/.."
./mvnw -B -ntp clean verify -DskipTests
tar -czf target/backend-tests.tar.gz -C target classes test-classes
python3 ci/compiled.py stamp
