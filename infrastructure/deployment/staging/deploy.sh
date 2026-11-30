#!/usr/bin/env bash
# deploy.sh — chay tren MAY DEPLOY (runner tren service, hoac may dev khi thu tay).
# Moi lenh deu tai mot bundle script moi len may test roi goi script o do.
#
#   deploy.sh up       nap image, thay/cap nhat moi truong staging bang rc cua tag
#   deploy.sh down     xoa moi truong neu dang chay dung tag
#
# Bien chung: STAGING_SSH_{HOST,PORT,USER,KEY,KNOWN_HOSTS}, STAGING_TAG.
# Rieng `up`: STAGING_IMAGE, STAGING_PWA_IMAGE, STAGING_CONSOLE_IMAGE (registry@sha256:...,
# backend tu find-evidence.py, web tu fetch-release.py), STAGING_SHA, STAGING_SOURCE_DIR
# (checkout cua tag, lay seed va qa-notes/X.Y.Z.md), STAGING_FILES_DIR (file da kiem sha256 cua fetch-release.py),
# STAGING_IOS_BUILD, STAGING_ANDROID_BUILD, STAGING_EXTENSION_BUILD (build cua artifact, tu fetch-release.py),
# tuy chon STAGING_ACTOR, STAGING_RUN_URL, STAGING_CI_RUN_URL, STAGING_CI_VALIDATED_AT.
# Staging khong build gi: chi keo artifact bat bien cua release CI.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

COMMAND="${1:-}"
case "$COMMAND" in
  up|down) ;;
  *) echo "Usage: deploy.sh up|down" >&2; exit 2 ;;
esac
: "${STAGING_SSH_HOST:?Set STAGING_SSH_HOST}"
: "${STAGING_SSH_USER:?Set STAGING_SSH_USER}"
: "${STAGING_SSH_KEY:?Set STAGING_SSH_KEY}"
: "${STAGING_SSH_KNOWN_HOSTS:?Set STAGING_SSH_KNOWN_HOSTS}"
: "${STAGING_TAG:?Set STAGING_TAG}"

STAGING_SSH_PORT="${STAGING_SSH_PORT:-22}"
[[ "$STAGING_SSH_PORT" =~ ^[1-9][0-9]{0,4}$ ]] && (( STAGING_SSH_PORT <= 65535 )) || { echo "STAGING_SSH_PORT must be 1..65535" >&2; exit 1; }

# Values become remote shell arguments: accept only the intended syntax.
[[ "$STAGING_TAG" =~ $RC_TAG_RE ]] || { echo "STAGING_TAG must look like v0.1.6-rc.1" >&2; exit 1; }
[[ "$STAGING_SSH_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || { echo "Invalid STAGING_SSH_HOST" >&2; exit 1; }
[[ "$STAGING_SSH_USER" =~ ^[a-zA-Z_][a-zA-Z0-9_.-]*$ ]] || { echo "Invalid STAGING_SSH_USER" >&2; exit 1; }
if [ "$COMMAND" = up ]; then
  : "${STAGING_IMAGE:?Set STAGING_IMAGE}"
  : "${STAGING_SHA:?Set STAGING_SHA}"
  : "${STAGING_SOURCE_DIR:?Set STAGING_SOURCE_DIR}"
  : "${STAGING_FILES_DIR:?Set STAGING_FILES_DIR}"
  for pair in "STAGING_IMAGE:$STAGING_IMAGE" "STAGING_PWA_IMAGE:${STAGING_PWA_IMAGE:-}" "STAGING_CONSOLE_IMAGE:${STAGING_CONSOLE_IMAGE:-}"; do
    [[ "${pair#*:}" =~ $DIGEST_REF_RE ]] || { echo "${pair%%:*} must be an immutable registry digest (<repo>@sha256:...)" >&2; exit 1; }
  done
  [[ "$STAGING_SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "STAGING_SHA must be a full commit SHA" >&2; exit 1; }
  # up-env.sh re-validates the exact shapes; here only shell-safe dotted numbers pass.
  BUILDS=''
  for pair in "ios-build:${STAGING_IOS_BUILD:-}" "android-build:${STAGING_ANDROID_BUILD:-}" \
              "extension-build:${STAGING_EXTENSION_BUILD:-}"; do
    [[ "${pair#*:}" =~ ^[0-9]{1,10}(\.[0-9]{1,10}){0,3}$ ]] || { echo "Missing or invalid --${pair%%:*} (from fetch-release.py)" >&2; exit 1; }
    BUILDS+=" --${pair%%:*} '${pair#*:}'"
  done
  # fetch-release.py da kiem sha256 va extension phang; o day chi kiem du bo.
  shopt -s nullglob
  FILES=("$STAGING_FILES_DIR"/*.zip)
  shopt -u nullglob
  [ "${#FILES[@]}" = 1 ] || { echo "STAGING_FILES_DIR needs exactly one extension .zip (from fetch-release.py)" >&2; exit 1; }
  shopt -s nullglob
  SEEDS=("$STAGING_SOURCE_DIR"/backend/src/main/resources/db/seeds/*__seed_dev_test_data.sql)
  shopt -u nullglob
  [ "${#SEEDS[@]}" = 1 ] || { echo "Expected one *__seed_dev_test_data.sql in the tag source" >&2; exit 1; }
  # QA test list of the tag's own version (optional): rendered and escaped here, before anything is uploaded.
  VERSION="${STAGING_TAG#v}"
  QA_NOTES="$STAGING_SOURCE_DIR/infrastructure/deployment/staging/qa-notes/${VERSION%-rc.*}.md"
  QA_HTML=''
  if [ -f "$QA_NOTES" ]; then
    QA_HTML=$(python3 -I -B "$DIR/render-qa-notes.py" "$QA_NOTES") || { echo "Cannot render $QA_NOTES" >&2; exit 1; }
  fi
  # up-env.sh re-validates these; quote-safe values only.
  OPTIONAL=''
  for pair in "actor:${STAGING_ACTOR:-}" "run-url:${STAGING_RUN_URL:-}" \
              "ci-run-url:${STAGING_CI_RUN_URL:-}" "ci-validated-at:${STAGING_CI_VALIDATED_AT:-}"; do
    name="${pair%%:*}" value="${pair#*:}"
    [ -n "$value" ] || continue
    [[ "$value" =~ ^[A-Za-z0-9.:/_+-]+$ ]] || { echo "Invalid value for --$name" >&2; exit 1; }
    OPTIONAL+=" --$name '$value'"
  done
fi

umask 077
TEMP=$(mktemp -d)
trap 'rm -rf -- "$TEMP"' EXIT
printf '%s\n' "$STAGING_SSH_KEY" > "$TEMP/key"
printf '%s\n' "$STAGING_SSH_KNOWN_HOSTS" > "$TEMP/known_hosts"
unset STAGING_SSH_KEY STAGING_SSH_KNOWN_HOSTS
SSH=(ssh -F /dev/null -p "$STAGING_SSH_PORT" -i "$TEMP/key" -o IdentitiesOnly=yes -o BatchMode=yes
     -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$TEMP/known_hosts"
     -o ConnectTimeout=15 -o ServerAliveInterval=20 "$STAGING_SSH_USER@$STAGING_SSH_HOST")

# State lives in the SSH user's home: snap Docker cannot bind-mount outside $HOME.
echo "Checking staging SSH: $STAGING_SSH_USER@$STAGING_SSH_HOST:$STAGING_SSH_PORT"
if ! REMOTE_DIR=$("${SSH[@]}" 'd="$HOME/staging/stayflow-staging"; test -f "$d/.env" && test -w "$d" && docker info >/dev/null && echo "$d"'); then
  echo "Staging preflight failed: check host/port reachability, key, known_hosts, ~/staging/stayflow-staging/.env and Docker access. No bundle uploaded." >&2
  exit 1
fi
[[ "$REMOTE_DIR" =~ ^/[a-zA-Z0-9/._-]+$ ]] || { echo 'Unexpected remote path' >&2; exit 1; }

# --- Image: test khong goi duoc registry, nen may deploy keo roi chuyen sang --
# Ten theo digest registry: da co ben test thi khong chuyen lai.
on_test() { "${SSH[@]}" "docker image inspect '$1' >/dev/null 2>&1"; }
# transfer <registry>@sha256:<hex> <repository tren may test>
transfer() {
  local ref="$1" local_image="$2:sha256-${1##*@sha256:}"
  if on_test "$local_image"; then
    echo "Image already on the test host: $local_image"
    return 0
  fi
  docker pull "$ref" >/dev/null
  docker tag "$ref" "$local_image"
  echo "Transferring $local_image"
  docker save "$local_image" | gzip -1 | "${SSH[@]}" 'gzip -dc | docker load' >/dev/null
  docker image rm "$local_image" "$ref" >/dev/null 2>&1 || true
}
if [ "$COMMAND" = up ]; then
  transfer "$STAGING_IMAGE" "$LOCAL_IMAGE_REPOSITORY"
  transfer "$STAGING_PWA_IMAGE" "$PWA_IMAGE_REPOSITORY"
  transfer "$STAGING_CONSOLE_IMAGE" "$CONSOLE_IMAGE_REPOSITORY"
fi

# --- Bundle: moi lan mot thu muc moi, `current` tro ban moi nhat ----------
# Temporary bundles avoid replacing files used by another operator. No secrets are uploaded.
"${SSH[@]}" "mkdir -p '$REMOTE_DIR/releases'"
BUNDLE=$("${SSH[@]}" "mktemp -d '$REMOTE_DIR/releases/run.XXXXXXXX'")
[[ "$BUNDLE" =~ ^/[a-zA-Z0-9/._-]+$ ]] || { echo 'Unexpected remote path' >&2; exit 1; }
mkdir -p "$TEMP/bundle/seeds" "$TEMP/bundle/files" "$TEMP/bundle/qa"
cp "$DIR"/*.sh "$DIR"/*.yml "$DIR"/*.template "$DIR"/*.sql "$TEMP/bundle/"
if [ "$COMMAND" = up ]; then
  cp "${SEEDS[0]}" "$TEMP/bundle/seeds/"
  [ -z "$QA_HTML" ] || printf '%s\n' "$QA_HTML" > "$TEMP/bundle/qa/notes.html"
  # chi extension .zip; khong co .apk/.ipa/.aab.
  cp -- "$STAGING_FILES_DIR"/* "$TEMP/bundle/files/"
fi
tar -C "$TEMP/bundle" -cf - . | "${SSH[@]}" "tar -xf - -C '$BUNDLE' && chmod 755 '$BUNDLE'"

# Preserve the bundle on failure so the operator can investigate/retry it.
case "$COMMAND" in
  up)
    "${SSH[@]}" "cd '$BUNDLE' && ./up-env.sh --tag '$STAGING_TAG' --sha '$STAGING_SHA' --backend '$STAGING_IMAGE' --pwa '$STAGING_PWA_IMAGE' --console '$STAGING_CONSOLE_IMAGE'$BUILDS$OPTIONAL && ./up-mailpit.sh && ./up-index.sh && ./ls.sh"
    ;;
  down)
    "${SSH[@]}" "cd '$BUNDLE' && ./down.sh '$STAGING_TAG' && ./ls.sh"
    ;;
esac

# `current` tro bundle moi nhat (lenh tay tren may test); giu 5 bundle gan nhat de dieu tra.
"${SSH[@]}" "cd '$REMOTE_DIR' && ln -sfn '$BUNDLE' current.tmp && mv -Tf current.tmp current \
  && ls -1dt releases/run.* | tail -n +6 | xargs -r rm -rf --"

# Dia chi co dinh cho job summary.
RESULT=$("${SSH[@]}" "cd '$BUNDLE' && ./urls.sh")
RESULT=$(grep -E '^[a-z]+_url=https?://[A-Za-z0-9.:-]+(/[a-z/]*)?$' <<< "$RESULT" || true)
echo "$RESULT"
# An empty line is not a valid step output, so nothing is written when urls.sh named no address.
[ -z "${GITHUB_OUTPUT:-}" ] || [ -z "$RESULT" ] || echo "$RESULT" >> "$GITHUB_OUTPUT"
echo "Staging $COMMAND complete for $STAGING_TAG. Runtime bundle: $BUNDLE"
