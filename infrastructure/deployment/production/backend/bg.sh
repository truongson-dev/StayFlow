#!/usr/bin/env bash
# bg.sh <image>   <image> = <BACKEND_IMAGE_REPOSITORY>@sha256:<64 hex>   or just   sha256:<64 hex>
#
# Blue/green deploy. A digest is mandatory: a moving tag could change under a running color.
#
#   1  lock; read the live color; the live color must be healthy and nginx must really send visitors to it
#   2  pull the image; a bad reference dies here, before anything else happens
#   3  verified database backup (pg_dump -Fc, sha256, pg_restore --list); a failure STOPS the deploy
#   4  replace the NON-live color (the previous version, kept for a week as the rollback target) with the new image
#   5  wait for readiness (Spring up, Flyway done, database reachable); unhealthy => stop it, nothing switched
#   6  smoke test through the preview listener, which talks to the new color only; failing => stop it, nothing switched
#   7  switch (one transaction, see switch_live in lib.sh), then watch.sh watches the new live color for an hour and
#      rolls back by itself on errors; Telegram reports each step
#
# The previous color KEEPS RUNNING for a week (./switch.sh goes back in under a second, sessions survive; reap.sh then
# stops it). The live color is never touched before step 7. Flyway of the new image migrates the shared database in
# step 4 and a rollback does NOT undo the schema: migrations must be additive (backend/README.md).
# Refused while a watch is still running: its rollback target must not be replaced.
#
# After the switch the watch is started (a transient systemd unit when possible) before anything is printed, and
# SIGHUP/SIGPIPE are ignored: an ssh drop cannot leave the new live color unwatched.
set -euo pipefail

REF="${1:?thiếu image, vd: ./bg.sh sha256:<64 hex>}"
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
require_state
take_lock

REPOSITORY=$(env_value BACKEND_IMAGE_REPOSITORY)
[ -n "$REPOSITORY" ] || die "Thiếu BACKEND_IMAGE_REPOSITORY trong $STATE_DIR/.env"
case "$REF" in
  sha256:*)   IMAGE="$REPOSITORY@$REF" ;;
  *@sha256:*) IMAGE="$REF" ;;
  *)          die "Image phải là digest (<repo>@sha256:<64 hex> hoặc sha256:<64 hex>), không nhận tag: $REF" ;;
esac
[ "${IMAGE%@sha256:*}" = "$REPOSITORY" ] || die "Image $IMAGE không thuộc $REPOSITORY"
[[ "${IMAGE##*@sha256:}" =~ ^[0-9a-f]{64}$ ]] || die "Digest phải gồm đúng 64 ký tự hex: $IMAGE"
TAG="${IMAGE##*@sha256:}"; TAG="${TAG:0:12}"

# --- 1. Read the live color, preflight ----------------------------------------------------------------------------
read_live
echo "==> live=$LIVE  idle=$IDLE  image=$IMAGE"

if [ "$(watch_get STATUS)" = RUNNING ]; then
  if watch_alive; then
    die "Watch của lần deploy trước còn chạy (đến $(date -d "@$(watch_get DEADLINE)" '+%F %T' 2>/dev/null || echo '?')). $(up "$IDLE") là đường lui của nó, chưa thay được. Xem ./status.sh"
  fi
  watch_finish "STATUS=ABORTED" "NOTE=watch process died" || true
  warn "Watch trước đã chết giữa chừng (đánh dấu ABORTED)."
fi

LIVE_S=$(state "$LIVE")
[ "$LIVE_S" = healthy ] \
  || die "$LIVE (live) đang không khoẻ ($LIVE_S). Prod đang hỏng, xử lý trước rồi mới deploy."
[ "$(actual_live)" = "$LIVE" ] \
  || die "nginx thực tế không gửi khách tới $LIVE như state ghi. Không deploy mù. Xem ./status.sh"

# --- 2. Pull ------------------------------------------------------------------------------------------------------
# A digest never changes content: already present means no pull. A wrong reference dies here, before any container.
docker image inspect "$IMAGE" >/dev/null 2>&1 \
  || timeout "$PULL_TIMEOUT" docker pull -q "$IMAGE" >/dev/null \
  || die "Không pull được $IMAGE"

notify info "Deploy bắt đầu: $TAG vào $IDLE (live: $LIVE $(version "$LIVE"))."

# --- 3. Verified backup: a failure stops the deploy before any color is touched -------------------------------------
if ! "$DIR/backup.sh" "before-$TAG"; then
  history "deploy   $TAG   FAIL (backup)"
  notify alert "Deploy $TAG DỪNG: backup DB lỗi. Chưa đụng màu nào, $LIVE vẫn live."
  die "Backup DB lỗi. Không deploy."
fi

# --- 4. Replace the idle color with the new image -------------------------------------------------------------------
# By name, not by Compose project: the very first deploy replaces the container the manual stack left behind.
# The idle color is not receiving visitors (checked above), so stopping it is safe.
IDLE_C=$(container "$IDLE")
if [ "$(state "$IDLE")" != missing ]; then
  dstop "$IDLE_C" >/dev/null 2>&1 || true
  drm "$IDLE_C" >/dev/null || die "Không xoá được $IDLE_C cũ"
fi
# The state records exactly what runs in this color. `cat >` keeps the owner and mode of the file.
SLOT_ENV="$STATE_DIR/.env.$IDLE"
NEW_ENV=$(grep -v '^IMAGE=' "$SLOT_ENV" || true; echo "IMAGE=$IMAGE")
printf '%s\n' "$NEW_ENV" > "$SLOT_ENV"
app_compose "$IDLE" up -d || { history "deploy   $IDLE $TAG   FAIL (compose up)"; die "docker compose up lỗi cho $IDLE. $LIVE vẫn live."; }

# --- 5. Readiness ---------------------------------------------------------------------------------------------------
abort_idle() {   # abort_idle <why> : stop the new color, leave the live one alone
  docker logs --tail 40 "$IDLE_C" >&2 || true
  dstop "$IDLE_C" >/dev/null 2>&1 || true
  history "deploy   $IDLE $TAG   FAIL ($1; da tat; $LIVE van live)"
  notify alert "Deploy $TAG DỪNG: $IDLE $1. Đã tắt $IDLE, $LIVE vẫn live, chưa chuyển gì."
  die "$IDLE $1, đã tắt. nginx KHÔNG bị động vào, $LIVE vẫn live."
}
printf '==> chờ %s healthy (tối đa %ss)' "$IDLE" "$HEALTH_WAIT_SECONDS"
status=$(wait_healthy "$IDLE_C")
[ "$status" = healthy ] || abort_idle "không healthy ($status)"
ready_probe "$IDLE" || abort_idle "không qua readiness"
echo "==> $IDLE healthy"

# --- 6. Smoke through the preview listener (idle color only, no visitor involved) ----------------------------------
# Public GETs only: no account needed. path:expected status.
for check in "/api/configuration/app-updates/public/ANDROID:200" "/api/authentication/me:401"; do
  path="${check%:*}"; want="${check##*:}"
  got=$(dexec "$NGINX" curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$PORT_PREVIEW$path" 2>/dev/null || true)
  [ "$got" = "$want" ] || abort_idle "smoke $path trả ${got:-không có}, cần $want"
done

# --- 7. Switch ------------------------------------------------------------------------------------------------------
# From here a dropped ssh session (SIGHUP) or a closed output pipe (SIGPIPE) must not stop this script: the live color
# would stay unwatched. Both are ignored, and the part after the switch runs without `set -e` so a failing echo cannot
# end it either. The watch is started BEFORE anything is printed. The smoke verdict is printed only once they are
# ignored, so a hangup seen after that line can no longer stop the switch half-way.
trap '' HUP PIPE
ok "Smoke qua preview: đạt"
if ! switch_live "$IDLE"; then
  history "deploy   $IDLE $TAG   FAIL (switch; da tra ve $LIVE)"
  if [ "$RESTORE_FAILED" = 1 ]; then
    notify alert "NGHIÊM TRỌNG: deploy $TAG chuyển sang $IDLE thất bại VÀ không xác nhận được việc trả về $LIVE. Kiểm tra nginx ngay: ./status.sh"
    die "Chuyển sang $IDLE thất bại và KHÔNG xác nhận được việc trả về $LIVE. Xem ./status.sh ngay."
  fi
  notify alert "Deploy $TAG: chuyển sang $IDLE THẤT BẠI, đã trả về $LIVE. $IDLE vẫn chạy để điều tra."
  die "Chuyển sang $IDLE không thành công. Đã trả về $LIVE ($IDLE vẫn chạy để điều tra)."
fi
PREVIOUS="$LIVE"
SWITCHED_AT=$(now)
set +e
if watch_put "STATUS=RUNNING" "PID=0" "LIVE=$IDLE" "PREVIOUS=$PREVIOUS" "SWITCHED_AT=$SWITCHED_AT" \
     "DEADLINE=$((SWITCHED_AT + WATCH_SECONDS))" "TAG=$TAG" "NOTE=started"; then
  if ! start_watch "$TAG"; then
    watch_finish "STATUS=ABORTED" "NOTE=watch could not start"
    notify alert "Đã chuyển sang $IDLE ($TAG) nhưng KHÔNG khởi động được watch tự rollback. Theo dõi tay: ./status.sh, ./errors.sh"
    warn "Không khởi động được watch."
  else
    # A watch that never says it is alive is as bad as one that did not start: the PID it writes proves it runs.
    for _ in $(seq 1 25); do watch_alive && break; sleep 0.2; done
    watch_alive || { notify alert "Watch của $IDLE ($TAG) đã được khởi động ($WATCH_LAUNCHER) nhưng chưa xác nhận đang chạy. Kiểm tra: ./status.sh"
                     warn "Watch chưa xác nhận chạy."; }
  fi
else
  notify alert "Đã chuyển sang $IDLE ($TAG) nhưng KHÔNG ghi được trạng thái watch, nên không có tự rollback. Theo dõi tay: ./status.sh, ./errors.sh"
  warn "Không ghi được trạng thái watch."
fi
PREVIOUS_V=$(version "$PREVIOUS")
echo "$(now)" > "$IDLE_SINCE" 2>/dev/null || warn "không ghi được $IDLE_SINCE"
history "deploy   $PREVIOUS $PREVIOUS_V -> $IDLE $TAG   ok"
echo "==> xong: $IDLE ($TAG) đang live. $PREVIOUS ($PREVIOUS_V) vẫn chạy làm đường lui."
notify info "Đã chuyển: $PREVIOUS $PREVIOUS_V -> $IDLE $TAG. Watch $((WATCH_SECONDS / 60)) phút đang chạy; $PREVIOUS giữ làm đường lui $IDLE_MAX_DAYS ngày."

echo
"$DIR/status.sh" || true
