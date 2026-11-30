#!/usr/bin/env bash
# Validate PR promotion before any registry access. develop and release/** accept any
# branch of this repository (only develop's content skips tests); main accepts release/** and hotfix/**.
set -euo pipefail
if [ "$EVENT" != pull_request ]; then exit 0; fi
case "$BASE" in
  release/*)
    [ "$HEAD_REPOSITORY" = "$REPOSITORY" ] || {
      echo 'Release pull requests must originate from this repository.'
      exit 1
    }
    ;;
  main)
    case "$HEAD" in release/*|hotfix/*) ;; *) echo 'Main accepts release and hotfix branches only.'; exit 1 ;; esac
    [ "$HEAD_REPOSITORY" = "$REPOSITORY" ] || {
      echo 'Main pull requests must originate from this repository.'
      exit 1
    }
    ;;
esac
