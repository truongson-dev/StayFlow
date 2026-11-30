#!/usr/bin/env bash
# lib.sh is sourced, never run: it must NOT be executable, otherwise people call `./lib.sh` and expect it to do
# something. Run from the repository root.
set -eo pipefail
fail=0
while IFS= read -r f; do
  [ ! -x "$f" ] || { echo "::error file=$f::lib.sh không được có bit thực thi"; fail=1; }
done < <(find infrastructure/deployment -name 'lib.sh' -type f)
exit "$fail"
