#!/usr/bin/env bash
# Run the staging script tests (stub Docker and SSH, no network) only when staging changed since the base commit.
# An unknown base (first push, force push, unreachable commit) runs them. Run from the repository root with
# BASE_SHA and SOURCE_SHA in the environment.
set -eo pipefail
if [[ "$BASE_SHA" =~ ^[0-9a-f]{40}$ && ! "$BASE_SHA" =~ ^0+$ ]] && git cat-file -e "$BASE_SHA^{commit}" 2>/dev/null \
  && git diff --quiet "$BASE_SHA...$SOURCE_SHA" -- infrastructure/deployment/staging .github/workflows/staging.yaml; then
  echo "infrastructure/deployment/staging and staging.yaml unchanged since $BASE_SHA: staging tests not needed"
  exit 0
fi
python3 -B -m unittest discover -s infrastructure/deployment/staging/tests -v
