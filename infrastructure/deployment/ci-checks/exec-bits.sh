#!/usr/bin/env bash
# Every deployment shell script except lib.sh must be executable. A script that lost its executable bit keeps CI
# green until the runner calls it and dies; this happened for real when files were synced with tar.
# Run from the repository root.
set -eo pipefail
fail=0
while IFS= read -r f; do
  [ -x "$f" ] || { echo "::error file=$f::thiếu bit thực thi (chmod +x)"; fail=1; }
done < <(find infrastructure/deployment -name '*.sh' -type f -not -name 'lib.sh')
exit "$fail"
