#!/usr/bin/env bash
# Gradle processes have exited; cache only job-private downloads and compiler data.
set -euo pipefail
cd "$(dirname "$0")/../.."
for path in .ci-gradle/caches .ci-gradle/wrapper; do
  [[ -d "$path" ]] || continue
  find "$path" -maxdepth 3 -type f -name '*.lock' -delete
done
