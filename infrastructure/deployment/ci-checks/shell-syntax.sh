#!/usr/bin/env bash
# Syntax check (bash -n) of every deployment shell script. Run from the repository root.
# It only catches syntax errors: it never runs a script, so logic errors (for example `pipefail` turning a `sed`
# that matched nothing into the death of the whole script) still need a real run on the test host.
set -eo pipefail
fail=0
while IFS= read -r f; do
  bash -n "$f" || { echo "::error file=$f::lỗi cú pháp"; fail=1; }
done < <(find infrastructure/deployment -name '*.sh' -type f)
exit "$fail"
