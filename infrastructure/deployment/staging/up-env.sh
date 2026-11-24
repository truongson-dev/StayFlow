#!/usr/bin/env bash
# up-env.sh — dung hoac cap nhat MOI TRUONG STAGING DUY NHAT cho mot tag rc:
# DB, backend, PWA, console sau mot gateway, cong co dinh (14001 API, 14002 PWA, 14003 console, 14005 admin).
#
#   ./up-env.sh --tag v0.1.6-rc.1 --sha <commit> \
#       --backend <registry>@sha256:<64 hex> --pwa <registry>@sha256:<64 hex> --console <registry>@sha256:<64 hex> \
#       --ios-build <N-1>.<run> --android-build <run> --extension-build X.Y.Z.<run> \
#       [--actor <ten>] [--run-url <url>] [--ci-run-url <url>] [--ci-validated-at <iso>]
#
# Image da duoc deploy.sh nap san vao may test (test khong goi duoc registry),
# ten stayflow-stg-<backend|pwa|console>:sha256-<digest>. File cai dat (extension
# .zip; iOS chi la build number TestFlight, Android Google Play chi la versionCode, hoac canh bao) nam trong $DIR/files, seed trong $DIR/seeds.
# Tag rc moi giu DB, media va .secrets; Flyway validate truoc khi thay moi truong dang chay.
# Catalog chi nap vao DB chua co catalog (ngoai tenant demo cua migration).
# Build vua giao (TestFlight, Google Play internal, zip extension) duoc bao cho backend: app da cai thay "Có bản mới".
# Xoa het: ./down.sh
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

USAGE="Dùng: ./up-env.sh --tag <tag> --sha <sha> --backend <digest> --pwa <digest> --console <digest> --ios-build <b> --android-build <b> --extension-build <b>"
TAG='' SHA='' DIGEST='' PWA_DIGEST='' CONSOLE_DIGEST='' ACTOR='' RUN_URL='' CI_RUN_URL='' CI_VALIDATED_AT=''
IOS_BUILD='' ANDROID_BUILD='' EXTENSION_BUILD=''
while [ $# -gt 0 ]; do
  [ $# -ge 2 ] || die "$1 thiếu giá trị"
  case "$1" in
    --tag) TAG="$2" ;;
    --sha) SHA="$2" ;;
    --backend) DIGEST="$2" ;;
    --pwa) PWA_DIGEST="$2" ;;
    --console) CONSOLE_DIGEST="$2" ;;
    --ios-build) IOS_BUILD="$2" ;;
    --android-build) ANDROID_BUILD="$2" ;;
    --extension-build) EXTENSION_BUILD="$2" ;;
    --actor) ACTOR="$2" ;;
    --run-url) RUN_URL="$2" ;;
    --ci-run-url) CI_RUN_URL="$2" ;;
    --ci-validated-at) CI_VALIDATED_AT="$2" ;;
    *) die "Tham số lạ: $1. $USAGE" ;;
  esac
  shift 2
done

# Moi gia tri deu vao meta va trang index: chi nhan dung cu phap mong doi.
URL_RE='^https?://[A-Za-z0-9.:/_-]+$'
[[ "$HEALTH_WAIT_SECONDS" =~ ^[1-9][0-9]*$ ]] && [ "$HEALTH_WAIT_SECONDS" -ge 2 ] || die "HEALTH_WAIT_SECONDS phải >= 2"
require_tag "$TAG"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "Thiếu hoặc sai --sha"
for ref in "$DIGEST" "$PWA_DIGEST" "$CONSOLE_DIGEST"; do
  [[ "$ref" =~ $DIGEST_REF_RE ]] || die "Image phải là <registry>@sha256:<64 hex>: ${ref:-thiếu}. $USAGE"
done
IMAGE="$LOCAL_IMAGE_REPOSITORY:sha256-${DIGEST##*@sha256:}"
PWA_IMAGE="$PWA_IMAGE_REPOSITORY:sha256-${PWA_DIGEST##*@sha256:}"
CONSOLE_IMAGE="$CONSOLE_IMAGE_REPOSITORY:sha256-${CONSOLE_DIGEST##*@sha256:}"
# Build cua chinh artifact rc (fetch-release.py): CFBundleVersion, versionCode, version trong manifest.json cua zip.
[[ "$IOS_BUILD" =~ ^[1-9][0-9]{0,8}\.[1-9][0-9]{0,8}$ ]] || die "Thiếu hoặc sai --ios-build (dạng 12.3294). $USAGE"
[[ "$ANDROID_BUILD" =~ ^[1-9][0-9]{0,9}$ ]] || die "Thiếu hoặc sai --android-build (versionCode). $USAGE"
[[ "$EXTENSION_BUILD" =~ ^[0-9]{1,5}(\.[0-9]{1,5}){2,3}$ ]] || die "Thiếu hoặc sai --extension-build (dạng 0.1.12.3294). $USAGE"
[ -z "$ACTOR" ] || [[ "$ACTOR" =~ ^[A-Za-z0-9_.-]{1,64}$ ]] || die "Sai --actor"
for url in "$RUN_URL" "$CI_RUN_URL"; do
  [ -z "$url" ] || [[ "$url" =~ $URL_RE ]] || die "URL không hợp lệ: $url"
done
[ -z "$CI_VALIDATED_AT" ] || [[ "$CI_VALIDATED_AT" =~ ^[0-9T:.+-]{10,40}$ ]] || die "Sai --ci-validated-at"
[ -f "$STAGING_DIR/.env" ] || die "Thiếu $STAGING_DIR/.env (xem infrastructure/deployment/staging/.env.example)"

# Seed va file cai dat di kem bundle, lay tu chinh tag / release CI cua tag.
shopt -s nullglob
seeds=("$DIR"/seeds/*__seed_dev_test_data.sql)
zips=("$DIR"/files/*.zip)
shopt -u nullglob
take_lock
docker info >/dev/null || die "Docker chưa sẵn sàng"
BIND=$(bind_address)
SCHEME=$(public_scheme)
LIVEKIT_NODE_IP=$(livekit_node_ip)
[ -n "$LIVEKIT_NODE_IP" ] || warn "STAYFLOW_STAGING_LIVEKIT_NODE_IP=off: gọi thoại chỉ có signaling, không có tiếng"
for image in "$IMAGE" "$PWA_IMAGE" "$CONSOLE_IMAGE"; do
  docker image inspect "$image" >/dev/null 2>&1 || die "Chưa có image $image trên máy test (deploy.sh nạp trước)"
done
[ "${#seeds[@]}" = 1 ] || die "Cần đúng một file seed *__seed_dev_test_data.sql trong $DIR/seeds"
[ "${#zips[@]}" = 1 ] || die "Cần đúng một extension .zip trong $DIR/files"
check_backend_env
check_mail_sink

# --- 0. Khong doi state/container dang chay truoc khi validate ----------
if [ -d "$LEGACY_ENVS_DIR" ]; then
  die "Còn môi trường staging kiểu cũ; kiểm tra và xoá có chủ đích bằng ./down.sh trước khi deploy"
fi
if [ ! -f "$ENV_FILE" ]; then
  volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT") \
    || die "Không kiểm được volume staging; không sinh khoá mới"
  [ -z "$volumes" ] || die "Volume DB/media đã có nhưng thiếu $ENV_FILE; khôi phục state và .secrets, không sinh khoá mới"
fi
if [ -f "$ENV_FILE" ]; then
  [ -f "$SECRETS_FILE" ] || die "Thiếu $SECRETS_FILE; khôi phục file, không sinh khoá mới"
  check_secrets "$SECRETS_FILE"
  ensure_admin_secret
  echo "==> Flyway preflight: validate migration của image ứng viên trên DB chỉ đọc"
  # Compose uses the existing state, but runs the candidate image in a disposable container.
  # timeout bounds connection/startup failures too; no Spring context or scheduler starts.
  # State cu chua co ADMIN_PORT/ADMIN_EDGE_SECRET trong .env: compose can ca hai de doc cau hinh.
  if ! IMAGE="$IMAGE" ADMIN_PORT="$ADMIN_PORT" ADMIN_EDGE_SECRET="$(sed -n 's/^ADMIN_EDGE_SECRET=//p' "$SECRETS_FILE")" \
      env_compose run --rm --no-deps -T --entrypoint java backend \
      -Dloader.main=com.diid.stayflow.shared.bootstrap.config.StagingFlywayPreflight \
      -cp /app/backend.jar org.springframework.boot.loader.launch.PropertiesLauncher; then
    die "Flyway preflight thất bại (hoặc quá 90s). Giữ môi trường đang chạy. Migration đã lên rc staging phải đóng băng; thêm migration mới, không repair checksum."
  fi
fi

mkdir -p "$ENV_DIR"
chmod 700 "$ENV_DIR"
trap 'rm -f -- "$SECRETS_FILE.tmp" "$ENV_FILE.tmp"' EXIT
# Sinh toan bo khoa mot lan cho doi song DB, khong phai cho moi rc.
if [ ! -f "$SECRETS_FILE" ]; then
  umask 077
  {
    cat <<ENV
POSTGRES_DB=stayflow
POSTGRES_USER=stayflow
POSTGRES_PASSWORD=$(random_secret)
AUTHENTICATION_ACCESS_KEY=$(random_secret)
RESERVATION_GUEST_ACCESS_KEY=$(random_secret)
AUTHENTICATION_SECRET_PEPPER=$(random_secret)
GUEST_DATA_PROTECTION_KEY_ID=staging-1
GUEST_DATA_PROTECTION_KEY=$(openssl rand -base64 32)
GUEST_IDENTITY_HASH_KEY=$(openssl rand -base64 32)
EINVOICE_DATA_PROTECTION_KEY_ID=staging-1
EINVOICE_DATA_PROTECTION_KEY=$(openssl rand -base64 32)
LIVEKIT_API_KEY=API$(openssl rand -hex 8)
LIVEKIT_API_SECRET=$(random_secret)
ENV
    web_push_secrets
  } > "$SECRETS_FILE.tmp"
  check_secrets "$SECRETS_FILE.tmp"
  mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"
fi
check_secrets "$SECRETS_FILE"
ensure_admin_secret
# Ban sao gateway giu nguyen duong dan qua cac rc.
install -m 644 "$DIR/gateway.conf.template" "$ENV_DIR/gateway.conf.template"

CLOCK_OFFSET=$(sed -n 's/^STAGING_CLOCK_OFFSET=//p' "$ENV_FILE" 2>/dev/null || true)
API=$(api_url)
# Chi de deploy nay bao build cho backend; khong can giu qua cac rc.
PUBLISH_TOKEN=$(random_secret)
umask 077
{
  cat "$SECRETS_FILE"
  clock_settings "$CLOCK_OFFSET"
  echo "STAGING_PROJECT=$PROJECT"
  echo "STAGING_BIND=$BIND"
  echo "API_PORT=$API_PORT"
  echo "PWA_PORT=$PWA_PORT"
  echo "CONSOLE_PORT=$CONSOLE_PORT"
  echo "ADMIN_PORT=$ADMIN_PORT"
  echo "LIVEKIT_RTC_PORT=$LIVEKIT_RTC_PORT"
  echo "LIVEKIT_NODE_IP=$LIVEKIT_NODE_IP"
  echo "STAGING_PUBLIC_SCHEME=$SCHEME"
  echo "BACKEND_ENV_FILE=$BACKEND_ENV_FILE"
  echo "APP_RELEASE_PUBLISH_TOKEN=$PUBLISH_TOKEN"
  echo "STAGING_MAIL_FROM=${TAG//./-}@staging.example.test"
  echo "GATEWAY_TEMPLATE=$ENV_DIR/gateway.conf.template"
  # Bind mount mot file giu inode cu: doi hash -> Compose tao lai gateway.
  echo "GATEWAY_CONFIG_HASH=$(sha256sum "$ENV_DIR/gateway.conf.template" | cut -d' ' -f1)"
  echo "IMAGE=$IMAGE"
  echo "PWA_IMAGE=$PWA_IMAGE"
  echo "CONSOLE_IMAGE=$CONSOLE_IMAGE"
  # Public key only; the matching secret remains in backend.staging.env.
  echo "RECAPTCHA_SITE_KEY=${RECAPTCHA_SITE_KEY:-}"
  # QR cua khach mo PWA tren cong 14002, nhu prod (/guest).
  echo "GUEST_APP_URL=$(guest_url)"
  # Link trong mail dung thu gui Agency mo console tren cong 14003, nhu prod (/console).
  echo "CONSOLE_URL=$(console_url)"
  # Thiet bi noi signaling LiveKit qua cong API (/livekit), nhu prod.
  echo "LIVEKIT_URL=$(livekit_url)"
  # Logo trong mail tai tu backend (cong API).
  echo "MAIL_LOGO_URL=$API/api/support/mail/stayflow-logo.png"
  echo "OTP_MAIL_LOGO_URL=$API/api/authentication/mail/stayflow-logo.png"
  # Staging khong dung Website; link trong mail tro Website cong khai (mail chi vao Mailpit).
  echo "WEBSITE_URL=https://room.diid.vn/landing-page/"
  echo "MAIL_HOST=$MAIL_HOST"
  echo "MAIL_PORT=$MAIL_PORT"
  echo "MAIL_NETWORK=$MAIL_NETWORK"
} > "$ENV_FILE.tmp"
mv "$ENV_FILE.tmp" "$ENV_FILE"
umask 022
write_meta deploying
trap 'rc=$?; rm -f -- "$SECRETS_FILE.tmp" "$ENV_FILE.tmp"; if [ "$rc" -ne 0 ]; then write_meta failed; refresh_index || true; fi' EXIT

ensure_mail_network

# --- 2. Chay ----------------------------------------------------------
echo "==> staging $TAG"
env_compose up -d --remove-orphans
for name in $(env_containers); do
  printf '==> chờ %s healthy (tối đa %ss)' "${name#"$PROJECT"-}" "$HEALTH_WAIT_SECONDS"
  if [ "$(wait_healthy "$name")" != healthy ]; then
    docker logs --tail 40 "$name" >&2 || true
    die "$name không healthy. Môi trường vẫn còn để xem log; xoá bằng ./down.sh"
  fi
  echo
done

# Healthcheck tung container khong chung minh route: goi qua chinh cong gateway.
smoke() {
  local code
  code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' "http://$BIND:$1$2" || true)
  [ "$code" = "$3" ] || die "Gateway :$1$2 trả $code, cần $3"
}
smoke "$API_PORT" /api/authentication/me 401
smoke "$PWA_PORT" / 302
smoke "$PWA_PORT" /guest 200
smoke "$PWA_PORT" /api/authentication/me 401
smoke "$CONSOLE_PORT" / 302
smoke "$CONSOLE_PORT" /console/login 200
smoke "$CONSOLE_PORT" /api/authentication/me 401
smoke "$ADMIN_PORT" / 302
smoke "$ADMIN_PORT" /api/authentication/me 401

# Only an empty catalog is initialized. The sanctioned demo tenant belongs to Flyway,
# so it is present even on a fresh database. Any other account/hotel keeps the DB untouched.
catalog_empty=$(docker exec -i "$DB_CONTAINER" psql -X -q -At -v ON_ERROR_STOP=1 \
  -U "$(sed -n 's/^POSTGRES_USER=//p' "$ENV_FILE")" \
  -d "$(sed -n 's/^POSTGRES_DB=//p' "$ENV_FILE")" <<'SQL'
SELECT NOT EXISTS (SELECT 1 FROM admins)
   AND NOT EXISTS (SELECT 1 FROM agency_accounts)
   AND NOT EXISTS (SELECT 1 FROM accommodation_owner WHERE id <> 'stayflow-demo-owner')
   AND NOT EXISTS (SELECT 1 FROM accommodations WHERE id <> 'stayflow-demo-hotel');
SQL
) || die "Không kiểm được catalog; không nạp seed"
case "$catalog_empty" in
  t)
    docker exec -i "$DB_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 \
      -U "$(sed -n 's/^POSTGRES_USER=//p' "$ENV_FILE")" \
      -d "$(sed -n 's/^POSTGRES_DB=//p' "$ENV_FILE")" < "${seeds[0]}" >/dev/null \
      || die "Seed catalog lỗi; transaction rollback, sửa nguyên nhân rồi deploy lại"
    ok "đã nạp catalog $(basename "${seeds[0]}") vào DB trống" ;;
  f) info "Catalog đã có dữ liệu; giữ nguyên, không nạp seed" ;;
  *) die "Kết quả kiểm catalog không hợp lệ; không nạp seed" ;;
esac
# Mat khau catalog chi dung de hien tai khoan QA; khong dang nhap hay ghi du lieu van hanh.
seed_password() {
  sed -n 's/^-- Password for every account below: \([^ ]*\).*/\1/p' "${seeds[0]}" 2>/dev/null | head -n 1
}

# QA can biet dang nhap bang gi: tai khoan doc tu DB, mat khau tu dong dau file seed
# cua chinh tag. Doc loi thi giu ban cu; khong chan deploy vi app van chay.
password=$(seed_password || true)
if [ -n "$password" ] && rows=$(docker exec -i "$DB_CONTAINER" psql -X -q -At -F $'\t' -v ON_ERROR_STOP=1 \
    -U "$(sed -n 's/^POSTGRES_USER=//p' "$ENV_FILE")" \
    -d "$(sed -n 's/^POSTGRES_DB=//p' "$ENV_FILE")" < "$DIR/accounts.sql"); then
  { printf 'PASSWORD\t%s\n' "$password"; [ -z "$rows" ] || printf '%s\n' "$rows"; } > "$ACCOUNTS_FILE.tmp"
  chmod 600 "$ACCOUNTS_FILE.tmp"
  mv "$ACCOUNTS_FILE.tmp" "$ACCOUNTS_FILE"
else
  warn "Không đọc được danh sách tài khoản; index giữ bản cũ"
fi

# --- 3. File cai dat va danh sach test cua chinh rc nay ----------------
publish_downloads "$DIR/files"
publish_qa_notes "$DIR/qa/notes.html" "$TAG"

# --- 4. Bao ban moi cho app da cai -------------------------------------
# Moi thiet bi QA hoi backend staging: Android mo link internal testing, iOS mo TestFlight, extension tai zip o index.
# Chi qua https (tailscale serve): http chi de thu tren loopback, thiet bi khong mo duoc.
VERSION="${TAG#v}"
VERSION="${VERSION%-rc.*}"
if [ "$SCHEME" = https ]; then
  publish_release ANDROID "$VERSION" "$ANDROID_BUILD" "$PLAY_INTERNAL_TEST_URL" "$PUBLISH_TOKEN"
  publish_release IOS "$VERSION" "$IOS_BUILD" "$TESTFLIGHT_BETA_URL" "$PUBLISH_TOKEN"
  publish_release EXTENSION "$VERSION" "$EXTENSION_BUILD" "$(port_url "$INDEX_PORT")/downloads/$(basename "${zips[0]}")" "$PUBLISH_TOKEN"
else
  warn "STAYFLOW_STAGING_PUBLIC_SCHEME=http: không báo bản mới cho app đã cài"
fi

write_meta ready
refresh_index
prune_images

echo
ok "API      $API/api"
ok "Khách    $(guest_url)"
ok "Console  $(console_url)/login"
info "$TAG · rc mới giữ DB, media và khoá · xoá ngay: ./down.sh"
