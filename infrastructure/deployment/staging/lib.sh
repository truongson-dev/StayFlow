# lib.sh — dung chung cho cac script staging tren MAY TEST.
# Khong chay truc tiep:  . "$DIR/lib.sh"
# shellcheck shell=bash
#
# MOT moi truong staging tai mot thoi diem, cong co dinh:
#   14000 index · 14001 backend API · 14002 PWA (/guest) · 14003 console (/console)
# Tag rc moi cap nhat ung dung, giu DB, media va .secrets.
# Staging khong build gi: image va file cai dat lay tu release CI.

# Trong $HOME: Docker ban snap tren may test khong bind-mount duoc ngoai home.
STAGING_DIR="${STAYFLOW_STAGING_DIR:-$HOME/staging/stayflow-staging}"
# Select the state directory through the process environment, then load host settings.
if [ -f "$STAGING_DIR/.env" ]; then
  set -a
  . "$STAGING_DIR/.env"
  set +a
fi
# State cua moi truong duy nhat: meta, .secrets, .env Compose, accounts.tsv.
ENV_DIR="$STAGING_DIR/env"
ENV_FILE="$ENV_DIR/.env"
META_FILE="$ENV_DIR/meta"
SECRETS_FILE="$ENV_DIR/.secrets"
ACCOUNTS_FILE="$ENV_DIR/accounts.tsv"
# Moi truong kieu cu (moi tag mot thu muc, cong ngau nhien): chi down.sh duoc xoa.
LEGACY_ENVS_DIR="$STAGING_DIR/envs"
# App mobile STAGING chi cai tu store, cung app com.diid.stayflow voi prod. Link tham gia internal testing cua Google
# Play (Play Console > Internal testing > Testers) co dinh theo app, khong doi theo ban; iOS: tester noi bo nhan ban
# trong app TestFlight (release CI gan moi ban vao nhom tester noi bo).
PLAY_INTERNAL_TEST_URL="https://play.google.com/apps/internaltest/4701629027082032595"
TESTFLIGHT_APP_URL="https://apps.apple.com/app/testflight/id899247664"
# Thong bao cap nhat trong app iOS STAGING mo thang app StayFlow (Apple ID 6819527962) trong TestFlight.
TESTFLIGHT_BETA_URL="itms-beta://beta.itunes.apple.com/v1/app/6819527962"
# Thu muc nginx phuc vu: index.html + downloads/<file>. Container index bind-mount
# CHINH thu muc nay: chi thay FILE ben trong, khong bao gio xoa/doi ten thu muc.
PUBLIC_DIR="$STAGING_DIR/public"
DOWNLOADS_DIR="$PUBLIC_DIR/downloads"
# Danh sach test cua rc dang chay (publish_qa_notes), index tro toi khi co.
QA_PAGE="$PUBLIC_DIR/qa.html"
# Danh sach cong tunnel.sh tren may deploy mo ra. Key tunnel chi doc duoc file nay.
PORTS_FILE="$STAGING_DIR/ports"
# Bien moi truong backend dien tay: file tren may, KHONG nam trong repo hay bundle.
# Mau va bang khoa: backend.staging.env.example.
# Cau hinh cua may (canh .env), ngoai env/: down.sh khong dung toi no.
BACKEND_ENV_FILE="${STAYFLOW_STAGING_BACKEND_ENV:-$STAGING_DIR/backend.staging.env}"
# Bat buoc, khong rong: OpenRouter (chatbot + PMS automation), DiFlow rieng cua staging, FCM,
# lien he VAPID cua web push khach. Thieu mot khoa la tinh nang do khong chay: up-env.sh dung lai.
BACKEND_ENV_REQUIRED="OPENROUTER_API_KEY CHATBOT_ENCRYPTION_KEY DIFLOW_BASE_URL DIFLOW_ACCESS_TOKEN
  DIFLOW_BOTTLENECK_ALERT_TOKEN FCM_CREDENTIALS_JSON NOTIFICATION_GUEST_WEB_PUSH_VAPID_SUBJECT"

# Mailpit la hop thu cua staging: backend chi gui toi day, KHONG BAO GIO gui mail that.
# Mang Docker dung chung chi de backend goi toi Mailpit; SMTP KHONG publish ra cong nao cua may.
# MAIL_HOST la ten container trong mang do, khong phai dia chi cua may.
MAIL_NETWORK="${STAYFLOW_STAGING_MAIL_NETWORK:-stayflow-staging-mail}"
MAIL_HOST="${STAYFLOW_STAGING_MAIL_HOST:-mailpit}"
MAIL_PORT="${STAYFLOW_STAGING_MAIL_PORT:-1025}"
MAILPIT_UI_PORT="${STAYFLOW_STAGING_MAILPIT_PORT:-12025}"
INDEX_PORT="${STAYFLOW_STAGING_INDEX_PORT:-14000}"
# Cong co dinh: extension/IPA (TestFlight)/AAB (Google Play) build san voi origin API nay, nen KHONG doi tuy tien.
API_PORT="${STAYFLOW_STAGING_API_PORT:-14001}"
PWA_PORT="${STAYFLOW_STAGING_PWA_PORT:-14002}"
CONSOLE_PORT="${STAYFLOW_STAGING_CONSOLE_PORT:-14003}"
# Cong admin: gateway them dau X-StayFlow-Edge, backend chi nhan tai khoan Admin qua cong nay.
ADMIN_PORT="${STAYFLOW_STAGING_ADMIN_PORT:-14005}"
# Media LiveKit (ICE TCP), cong TCP tho: tunnel.sh mo bang `tailscale serve --tcp`, khong HTTPS, khong UDP.
LIVEKIT_RTC_PORT="${STAYFLOW_STAGING_LIVEKIT_RTC_PORT:-14004}"

# Ten co dinh: chi mot moi truong. Volume DB va media giu qua cac rc.
PROJECT=stayflow-stg
BACKEND_CONTAINER=stayflow-stg-backend
DB_CONTAINER=stayflow-stg-db
PWA_CONTAINER=stayflow-stg-pwa
CONSOLE_CONTAINER=stayflow-stg-console
GATEWAY_CONTAINER=stayflow-stg-gateway
LIVEKIT_CONTAINER=stayflow-stg-livekit
INDEX_CONTAINER=stayflow-stg-index

# Image nap tu may deploy bang `docker save | docker load` (may test khong goi
# duoc registry). Ten theo digest registry: cung ten la cung noi dung.
LOCAL_IMAGE_REPOSITORY=stayflow-stg-backend
PWA_IMAGE_REPOSITORY=stayflow-stg-pwa
CONSOLE_IMAGE_REPOSITORY=stayflow-stg-console
IMAGE_REPOSITORIES="$LOCAL_IMAGE_REPOSITORY $PWA_IMAGE_REPOSITORY $CONSOLE_IMAGE_REPOSITORY"
DIGEST_REF_RE='^[a-zA-Z0-9][a-zA-Z0-9./:_-]*@sha256:[0-9a-f]{64}$'

HEALTH_WAIT_SECONDS="${HEALTH_WAIT_SECONDS:-180}"

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  B=$'\e[1m' R=$'\e[31m' G=$'\e[32m' Y=$'\e[33m' D=$'\e[2m' N=$'\e[0m'
else
  B='' R='' G='' Y='' D='' N=''
fi

ok()   { echo "  ${G}✔${N} $*"; }
warn() { echo "  ${Y}!${N} $*"; }
info() { echo "  ${D}$*${N}"; }
die()  { echo "  ${R}✘ $*${N}" >&2; exit 1; }

# --- TAG ---------------------------------------------------------------
# Chi nhan tag rc: v<major>.<minor>.<patch>-rc.<n>. Tag di vao meta, ten file
# tai ve va trang index, nen phai chan ky tu la tai day.
RC_TAG_RE='^v(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})-rc\.([1-9][0-9]{0,3})$'

require_tag() {
  [[ "${1:-}" =~ $RC_TAG_RE ]] || die "Tag phải có dạng v0.1.6-rc.1: ${1:-}"
}

# Mot moi truong chi "healthy" khi moi container deu healthy.
env_containers() { echo "$BACKEND_CONTAINER $LIVEKIT_CONTAINER $PWA_CONTAINER $CONSOLE_CONTAINER $GATEWAY_CONTAINER"; }

# --- Dia chi -----------------------------------------------------------
# Docker bind loopback; may deploy hut cong ve qua tunnel roi tailscale serve
# mo HTTPS trong Tailnet (camera quet QR cua PWA chi chay tren HTTPS).
bind_address() {
  local value="${STAYFLOW_STAGING_BIND:-}"
  [ -n "$value" ] || die "Thiếu STAYFLOW_STAGING_BIND. Xem $STAGING_DIR/.env"
  case "$value" in
    0.0.0.0|'*'|'::'|'[::]') die "Không bind staging lên mọi interface; dùng 127.0.0.1" ;;
  esac
  echo "$value"
}

# Dia chi QA go vao (ten *.ts.net cua may deploy), khong phai dia chi Docker bind.
public_host() { echo "${STAYFLOW_STAGING_PUBLIC_HOST:-$(bind_address)}"; }

# IP LiveKit quang ba trong ICE candidate cho media: IPv4 Tailnet cua may chay tunnel.sh
# (`tailscale ip -4` tren service). Chu y bo media thi ghi ro `off`: goi thoai chi co signaling.
livekit_node_ip() {
  local value="${STAYFLOW_STAGING_LIVEKIT_NODE_IP:-}"
  case "$value" in
    off) echo '' ;;
    '') die "Thiếu STAYFLOW_STAGING_LIVEKIT_NODE_IP (IPv4 Tailnet của máy chạy tunnel.sh; cố ý không có tiếng thì ghi off)" ;;
    *) [[ "$value" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] \
         || die "STAYFLOW_STAGING_LIVEKIT_NODE_IP phải là IPv4 Tailnet của máy chạy tunnel.sh hoặc off"
       echo "$value" ;;
  esac
}

# https khi qua tailscale serve (mac dinh); http chi de thu tren loopback.
public_scheme() {
  case "${STAYFLOW_STAGING_PUBLIC_SCHEME:-https}" in
    http|https) echo "${STAYFLOW_STAGING_PUBLIC_SCHEME:-https}" ;;
    *) die "STAYFLOW_STAGING_PUBLIC_SCHEME phải là http hoặc https" ;;
  esac
}

port_url() { echo "$(public_scheme)://$(public_host):$1"; }
api_url()     { port_url "$API_PORT"; }
guest_url()   { echo "$(port_url "$PWA_PORT")/guest"; }
console_url() { echo "$(port_url "$CONSOLE_PORT")/console"; }
admin_url()   { echo "$(port_url "$ADMIN_PORT")/console"; }
# Signaling LiveKit cho thiet bi di qua cong API, prefix /livekit nhu prod (wss://room.diid.vn/livekit).
livekit_url() {
  local scheme; scheme=$(public_scheme)
  echo "${scheme/http/ws}://$(public_host):$API_PORT/livekit"
}

# --- Mang mail dung chung ----------------------------------------------
# Tao o day chu khong de compose tao, de thu tu bat khong quan trong.
ensure_mail_network() {
  docker network inspect "$MAIL_NETWORK" >/dev/null 2>&1 && return 0
  info "tạo mạng $MAIL_NETWORK"
  docker network create "$MAIL_NETWORK" >/dev/null
}

# --- Cong ---------------------------------------------------------------
# Danh sach co dinh cho tunnel.sh; ghi tung file (tmp + mv), khong phu thuoc meta.
# Cong HTTP mot dong so; cong TCP tho (media LiveKit) co hau to /tcp.
write_ports() {
  local p
  for p in "$MAILPIT_UI_PORT" "$INDEX_PORT" "$API_PORT" "$PWA_PORT" "$CONSOLE_PORT" "$ADMIN_PORT" "$LIVEKIT_RTC_PORT"; do
    [[ "$p" =~ ^[1-9][0-9]{0,4}$ ]] && (( p <= 65535 )) || die "Cổng không hợp lệ: $p"
  done
  { printf '%s\n' "$MAILPIT_UI_PORT" "$INDEX_PORT" "$API_PORT" "$PWA_PORT" "$CONSOLE_PORT" "$ADMIN_PORT" | sort -un
    echo "$LIVEKIT_RTC_PORT/tcp"; } > "$PORTS_FILE.tmp"
  chmod 644 "$PORTS_FILE.tmp"
  mv "$PORTS_FILE.tmp" "$PORTS_FILE"
}

# --- Compose -----------------------------------------------------------
# Hai file, mot project: backend + DB, roi PWA, console va gateway cong khai.
env_compose() {
  timeout --foreground --kill-after=5s 90s docker compose --env-file "$ENV_FILE" -f "$DIR/docker-compose.backend.yml" \
    -f "$DIR/docker-compose.web.yml" -p "$PROJECT" "$@"
}

# Thieu bat ky khoa nao deu dung: khong the biet du lieu nao da ma hoa bang khoa bi mat.
check_secrets() {
  local file="$1" key
  for key in POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD AUTHENTICATION_ACCESS_KEY RESERVATION_GUEST_ACCESS_KEY \
           AUTHENTICATION_SECRET_PEPPER GUEST_DATA_PROTECTION_KEY_ID GUEST_DATA_PROTECTION_KEY GUEST_IDENTITY_HASH_KEY \
           EINVOICE_DATA_PROTECTION_KEY_ID EINVOICE_DATA_PROTECTION_KEY LIVEKIT_API_KEY LIVEKIT_API_SECRET \
           NOTIFICATION_GUEST_WEB_PUSH_VAPID_PUBLIC_KEY NOTIFICATION_GUEST_WEB_PUSH_VAPID_PRIVATE_KEY \
           NOTIFICATION_GUEST_WEB_PUSH_ENCRYPTION_KEY; do
    grep -Eq "^$key=.+" "$file" || die "Thiếu $key trong .secrets; khôi phục khoá gốc, không sinh lại"
  done
}

# Dau cong admin. Khong ma hoa du lieu nao nen sinh them cho state cu la an toan (khac cac khoa o check_secrets);
# giu nguyen qua cac rc nhu moi khoa trong .secrets.
ensure_admin_secret() {
  grep -Eq '^ADMIN_EDGE_SECRET=.+' "$SECRETS_FILE" && return 0
  ( umask 077; printf 'ADMIN_EDGE_SECRET=%s\n' "$(openssl rand -hex 32)" >> "$SECRETS_FILE" )
}

# One persisted clock setting, delivery always follows it. Both deploy and clock.sh use this.
clock_settings() {
  printf 'STAGING_CLOCK_OFFSET=%s\n' "$1"
  if [ -n "$1" ]; then echo 'STAGING_DELIVERY_ENABLED=false'; else echo 'STAGING_DELIVERY_ENABLED=true'; fi
}

# --- Bien backend tu file tren may ------------------------------------
# Khoa ma compose tu dat cho backend (`environment` cua service backend): bat/tat tinh nang,
# khoa giu theo DB, URL theo cong co dinh, Mailpit. Mot nguon: chinh docker-compose.backend.yml.
backend_owned_keys() {
  awk '/^  backend:$/ { backend = 1; next }
       backend && /^  [a-z]/ { exit }
       backend && /^    environment:$/ { block = 1; next }
       block && /^    [a-z_]+:/ { block = 0 }
       block && /^      [A-Z][A-Z0-9_]*:/ { sub(/^ +/, ""); sub(/:.*/, ""); print }' "$DIR/docker-compose.backend.yml"
}

# Gia tri cua cac khoa bat buoc, doc nhu `docker compose` doc env_file: nhay don giu nguyen, nhay kep
# bo escape, ` #` mo dau chu thich, khoa lap lai thi dong cuoi thang. Chi in TEN khoa theo loai loi,
# KHONG BAO GIO in gia tri:
#   cr | syntax <dong> | blank <khoa> | expand <khoa> | json <khoa>
# blank = thieu, rong hoac chi co khoang trang. expand = con `$` ngoai nhay don, compose se noi suy nen
# gia tri that khong doc duoc tu file. json = FCM_CREDENTIALS_JSON khong phai object service account.
backend_env_problems() {
  python3 -I - "$@" <<'PY'
import json, re, sys

path, required = sys.argv[1], sys.argv[2:]
data = open(path, "rb").read()
if b"\r" in data:
    print("cr")
    sys.exit(0)
text = data.decode("utf-8", "surrogateescape")
tail = re.compile(r"[ \t]*(?:#[^\n]*)?(?:\n|\Z)")
statement = re.compile(r"[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_.-]*)[ \t]*=[ \t]*")
double = re.compile(r'"((?:[^"\\]|\\.)*)"', re.S)
escapes = {"n": "\n", "r": "\r", "t": "\t", "\\": "\\", '"': '"', "$": "$"}


def syntax(pos):
    print("syntax", text.count("\n", 0, pos) + 1)
    sys.exit(0)


values, pos = {}, 0
while pos < len(text):
    blank = tail.match(text, pos)
    if blank:
        pos = blank.end()
        continue
    found = statement.match(text, pos)
    if not found:
        syntax(pos)
    key, pos = found.group(1), found.end()
    if text.startswith("'", pos):
        end = text.find("'", pos + 1)
        if end < 0:
            syntax(pos)
        value, pos, expand = text[pos + 1:end], end + 1, False
    elif text.startswith('"', pos):
        quoted = double.match(text, pos)
        if not quoted:
            syntax(pos)
        value = re.sub(r'\\([nrt\\"$])', lambda m: escapes[m.group(1)], quoted.group(1))
        expand, pos = "$" in quoted.group(1).replace("$$", ""), quoted.end()
    else:
        end = text.find("\n", pos)
        end = len(text) if end < 0 else end
        value = re.sub(r"[ \t]+#.*$", "", text[pos:end]).strip()
        expand, pos = "$" in value.replace("$$", ""), end
    if not tail.match(text, pos):
        syntax(pos)
    values[key] = (value, expand)

for key in required:
    value, expand = values.get(key, ("", False))
    if not value.strip():
        print("blank", key)
    elif expand:
        print("expand", key)
    elif key == "FCM_CREDENTIALS_JSON":
        try:
            account = json.loads(value)
            valid = isinstance(account, dict) and account.get("type") == "service_account"
        except Exception:
            valid = False
        if not valid:
            print("json", key)
PY
}

# Chi kiem ten khoa, quyen file va gia tri khong rong; KHONG in gia tri nao. Gom het loi roi
# dung mot lan, de dien file mot luot. Moi kiem tra nam o day: up-env.sh goi truoc khi xoa gi.
check_backend_env() {
  local file="$BACKEND_ENV_FILE" key mode owned problems kind arg missing='' expanding='' badjson='' errors='' extra=''
  [ -f "$file" ] && [ -r "$file" ] || die "Thiếu hoặc không đọc được $file (mẫu: backend.staging.env.example)"
  mode=$(stat -c '%a' "$file")
  [[ "$mode" =~ ^[0-7]00$ ]] || die "$file phải chmod 600 (đang $mode)"
  # Khong kiem duoc thi dung (khong bao gio coi la dat); stderr bo di vi loi co the nhac den noi dung file.
  command -v python3 >/dev/null || die "Cần python3 trên máy test để kiểm $file"
  problems=$(backend_env_problems "$file" $BACKEND_ENV_REQUIRED 2>/dev/null) || die "Không kiểm được $file (python3 lỗi)"
  while read -r kind arg; do
    case "$kind" in
      cr)     die "$file có ký tự CR (đuôi dòng CRLF): lưu lại với kết thúc dòng LF" ;;
      syntax) die "$file dòng $arg không đúng dạng KEY=value (nháy đơn để giữ nguyên giá trị, có thể xuống dòng trong nháy)" ;;
      blank)  missing="$missing $arg" ;;
      expand) expanding="$expanding $arg" ;;
      json)   badjson="$badjson $arg" ;;
    esac
  done <<< "$problems"
  [ -z "$missing" ] || errors="thiếu hoặc để rỗng:$missing"
  [ -z "$expanding" ] || errors="${errors:+$errors; }còn \$ ngoài nháy đơn nên compose nội suy (bọc nháy đơn):$expanding"
  [ -z "$badjson" ] || errors="${errors:+$errors; }không phải JSON service account:$badjson"
  [ -z "$errors" ] || die "$file $errors (xem backend.staging.env.example)"
  # Khoa staging tu dat ma van nam trong file thi bi compose ghe de, khong co tac dung; voi khoa
  # sinh rieng (DB, auth, guest, einvoice, LiveKit, VAPID) thi do con la ban sao bi mat cua noi khac.
  owned=$(backend_owned_keys)
  [ -n "$owned" ] || die "Không đọc được khoá backend trong docker-compose.backend.yml"
  for key in $owned; do
    grep -Eq "^$key=" "$file" && extra="$extra $key"
  done
  [ -z "$extra" ] || die "$file có khoá staging tự đặt/tự sinh, xoá khỏi file:$extra"
  grep -Eq '^NOTIFICATION_GUEST_WEB_PUSH_VAPID_SUBJECT=(mailto:[^[:space:]]+|https://[^[:space:]/]+.*)$' "$file" \
    || die "NOTIFICATION_GUEST_WEB_PUSH_VAPID_SUBJECT phải là mailto:<email> hoặc https://<host>"
}

# Hop thu Mailpit: ten container, cong SMTP va mang dung chung phai dung cu phap.
check_mail_sink() {
  [[ "$MAIL_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || die "STAYFLOW_STAGING_MAIL_HOST (container Mailpit) sai: $MAIL_HOST"
  [[ "$MAIL_PORT" =~ ^[1-9][0-9]{0,4}$ ]] && [ "$MAIL_PORT" -le 65535 ] \
    || die "STAYFLOW_STAGING_MAIL_PORT (SMTP Mailpit) sai: $MAIL_PORT"
  [[ "$MAIL_NETWORK" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || die "STAYFLOW_STAGING_MAIL_NETWORK (mạng Mailpit) sai: $MAIL_NETWORK"
}

# Web push khach giu theo DB: cap khoa VAPID P-256 (public base64url 65 byte, private base64 PKCS8)
# va khoa AES 32 byte ma hoa subscription, dung dinh dang GuestWebPushConfiguration doc.
# Sinh het vao bien, kiem tung gia tri roi moi in ca ba dong: loi thi khong in dong nao, de
# nguoi goi khong bao gio ghi nua bo khoa.
web_push_secrets() {
  local private public encryption
  private=$(openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -outform DER | base64 -w0)
  public=$(printf '%s' "$private" | base64 -d | openssl pkey -inform DER -pubout -outform DER \
             | tail -c 65 | base64 -w0 | tr '+/' '-_' | tr -d '=')
  encryption=$(openssl rand -base64 32)
  [ -n "$private" ] && [ "${#public}" = 87 ] && [ -n "$encryption" ] || die "Không sinh được khoá web push"
  printf '%s\n' "NOTIFICATION_GUEST_WEB_PUSH_VAPID_PUBLIC_KEY=$public" \
    "NOTIFICATION_GUEST_WEB_PUSH_VAPID_PRIVATE_KEY=$private" \
    "NOTIFICATION_GUEST_WEB_PUSH_ENCRYPTION_KEY=$encryption"
}

# --- Trang thai --------------------------------------------------------
# healthy | starting | unhealthy | stopped | missing
state() {
  local s
  s=$(docker inspect -f '{{.State.Status}}{{if .State.Health}} {{.State.Health.Status}}{{end}}' \
        "$1" 2>/dev/null) || { echo missing; return; }
  case "$s" in
    "running healthy")  echo healthy ;;
    "running starting") echo starting ;;
    running*)           echo unhealthy ;;
    *)                  echo stopped ;;
  esac
}

# Trang thai chung cua moi truong: container te nhat quyet dinh.
env_state() {
  local name st worst=healthy
  for name in $(env_containers); do
    st=$(state "$name")
    case "$st" in
      healthy) ;;
      starting) [ "$worst" = healthy ] && worst=starting ;;
      *) worst="$st"; break ;;
    esac
  done
  echo "$worst"
}

wait_healthy() {
  local name="$1" st i
  for i in $(seq 1 $((HEALTH_WAIT_SECONDS / 2))); do
    st=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
           "$name" 2>/dev/null || echo missing)
    [ "$st" = healthy ] && break
    [ $((i % 5)) = 0 ] && printf '.' >&2
    sleep 2
  done
  echo >&2
  echo "$st"
}

# --- Khoa ---------------------------------------------------------------
# One host lock keeps up/down and shared services serialized.
# Keep it outside env: deleting the environment must never delete its lock.
take_lock() {
  mkdir -p "$STAGING_DIR"
  exec 9> "$STAGING_DIR/.staging.lock"
  flock -n 9 || die "Staging đang có thao tác khác; thử lại sau"
}

# --- Meta: tag nao, commit nao, image nao ------------------------------
# ls/index chi doc file nay, khong hoi Gitea.
# Thieu file hoac thieu khoa = tra ve rong, KHONG phai loi: moi truong dung
# do nua chung van phai liet ke va van phai xoa duoc.
meta_value() {
  [ -f "$1" ] || return 0
  sed -n "s/^$2=//p" "$1" 2>/dev/null | tail -n 1 || true
}

# write_meta <status>; cac gia tri khac lay tu bien cua up-env.sh.
write_meta() {
  local status="$1" now created
  now=$(date +%s)
  created=$(meta_value "$META_FILE" created_at)
  cat > "$META_FILE.tmp" <<META
tag=$TAG
sha=$SHA
image=$IMAGE
digest=$DIGEST
pwa_image=$PWA_IMAGE
console_image=$CONSOLE_IMAGE
pwa_digest=$PWA_DIGEST
console_digest=$CONSOLE_DIGEST
created_at=${created:-$now}
updated_at=$now
status=$status
actor=$ACTOR
run_url=$RUN_URL
ci_run_url=$CI_RUN_URL
ci_validated_at=$CI_VALIDATED_AT
META
  mv "$META_FILE.tmp" "$META_FILE"
}

# --- Mat khau DB: sinh tai cho, khong bao gio ra khoi may test ---------
random_secret() { openssl rand -hex 24; }

# --- File tai ve -------------------------------------------------------
# Chi extension .zip: khong co .apk/.ipa/.aab. IPA staging ky App Store chi cai qua TestFlight, AAB ky khoa release chi cai qua Google Play.
DOWNLOAD_NAME_RE='^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.zip$'

# Doi tung FILE (tmp cung thu muc + mv), khong bao gio xoa hay doi ten thu muc
# downloads/public: container index bind-mount thu muc, thay thu muc la index
# thay ban cu (loi 2026-10: index hien trang 14/10 va downloads rong).
# publish_downloads <thu muc>: thay bo file tai ve bang file trong thu muc do.
publish_downloads() {
  local source="$1" file name keep=''
  mkdir -p "$DOWNLOADS_DIR"
  chmod 755 "$PUBLIC_DIR" "$DOWNLOADS_DIR"
  for file in "$source"/*; do
    [ -e "$file" ] || continue
    name=$(basename "$file")
    [[ "$name" =~ $DOWNLOAD_NAME_RE ]] && [ -f "$file" ] && [ ! -L "$file" ] || die "Tên file không được phép: $name"
  done
  for file in "$source"/*; do
    [ -f "$file" ] || continue
    name=$(basename "$file")
    install -m 644 "$file" "$DOWNLOADS_DIR/.$name.tmp"
    mv -f "$DOWNLOADS_DIR/.$name.tmp" "$DOWNLOADS_DIR/$name"
    keep+="$name"$'\n'
    ok "đã publish $name"
  done
  # File cua rc cu (hoac file tam sot lai) thi xoa tung file, giu thu muc.
  for file in "$DOWNLOADS_DIR"/* "$DOWNLOADS_DIR"/.[!.]*; do
    [ -f "$file" ] || continue
    grep -qxF "$(basename "$file")" <<< "$keep" || rm -f -- "$file"
  done
}

# --- Thong bao ban moi cho app da cai ------------------------------------
# publish_release <ANDROID|IOS|EXTENSION> <X.Y.Z> <build> <url> <token>: bao backend STAGING build vua giao va noi
# cai no (configuration app-update policy). Token chi di qua stdin (curl -K -), khong nam trong argv/ps.
# Gia tri da kiem cu phap o up-env.sh nen JSON khong can escape. Cung build lan nua: backend giu nguyen.
publish_release() {
  local code
  code=$(printf 'header = "Authorization: Bearer %s"\n' "$5" | curl -s -o /dev/null -m 15 -w '%{http_code}' -K - \
    -X PUT -H 'Content-Type: application/json' \
    --data "{\"version\":\"$2\",\"build\":\"$3\",\"url\":\"$4\"}" \
    "http://$BIND:$API_PORT/api/configuration/app-updates/releases/$1" || true)
  [ "$code" = 200 ] || die "Backend không nhận thông báo bản mới $1 (HTTP ${code:-không phản hồi}); app đã cài sẽ không thấy bản $3"
  ok "đã báo bản mới $1 $3"
}

# Xoa file tai ve (khong xoa thu muc). Thu muc con kieu cu downloads/<slug>/ cung xoa.
# Danh sach test di theo rc nen xoa cung.
clear_downloads() {
  local entry
  rm -f -- "$QA_PAGE"
  [ -d "$DOWNLOADS_DIR" ] || return 0
  for entry in "$DOWNLOADS_DIR"/* "$DOWNLOADS_DIR"/.[!.]*; do
    [ -e "$entry" ] || continue
    rm -rf -- "$entry"
  done
}

# --- Danh sach test cua rc -------------------------------------------
# publish_qa_notes <fragment HTML> <tag>: deploy.sh render qa-notes/X.Y.Z.md cua chinh tag thanh fragment
# (render-qa-notes.py, da escape). Boc thanh trang qa.html (tmp + mv, giu thu muc public/); tag khong co
# ghi chu thi xoa trang cua rc truoc de index khong tro nham ban.
publish_qa_notes() {
  local fragment="$1" tag="$2"
  if [ ! -f "$fragment" ]; then
    rm -f -- "$QA_PAGE"
    info "Tag không có danh sách test (qa-notes); index bỏ mục này"
    return 0
  fi
  {
    render_head
    printf '<header class="hero">\n<div class="brand"><svg class="logo" aria-hidden="true"><use href="#i-logo"/></svg><h1>StayFlow <span class="env">Staging</span></h1></div>\n'
    printf '<div class="rc"><span class="tag">Cần test · %s</span></div>\n' "$(esc "$tag")"
    printf '<div class="meta"><a class="pill" href="./">Về trang chính</a></div>\n</header>\n'
    printf '<article class="qa">\n'
    cat "$fragment"
    printf '</article>\n</main>\n</body>\n</html>\n'
  } > "$PUBLIC_DIR/.qa.html.tmp"
  chmod 644 "$PUBLIC_DIR/.qa.html.tmp"
  mv -f "$PUBLIC_DIR/.qa.html.tmp" "$QA_PAGE"
  ok "đã publish danh sách test qa.html"
}

# Muc tren index tro toi danh sach test cua rc; khong co trang thi khong co muc.
render_qa() {
  [ -f "$QA_PAGE" ] || return 0
  printf '<section>\n<h2>Cần test trong bản này</h2>\n<div class="tiles">\n'
  tile check "Danh sách test" "Thay đổi từ bản trước và các bước kiểm tra" "qa.html"
  printf '</div>\n</section>\n'
}

# --- Trang index va danh sach cong ------------------------------------
html() { sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g; s/"/\&quot;/g'; }

# esc <gia tri>: html() cho mot tham so, de khong lap printf '%s' | html khap noi.
esc() { printf '%s' "$1" | html; }

# icon <ten> [lop css]: bieu tuong trong sprite o dau trang (render_head). Ten co dinh, khong phai du lieu.
icon() { printf '<svg class="ic%s" aria-hidden="true"><use href="#i-%s"/></svg>' "${2:+ $2}" "$1"; }

# App chinh cua tung loai tai khoan (moi dong mot app), theo cach dang nhap cua tung app:
# console tach trang theo loai (/login, /login/agency, /login/admin, /login/staff);
# extension la app le tan; app mobile cho moi nhan vien, Owner chon khach san.
# Khong app nao chan theo vai tro: day la goi y cho QA, khong phai quyen.
account_apps() {
  case "$1:$2" in
    OWNER:*)               printf '%s\n' "Console › Owner" "App mobile" ;;
    AGENCY:*)              printf '%s\n' "Console › Agency" ;;
    ADMIN:*)               printf '%s\n' "Console › Admin" ;;
    STAFF:*Receptionist*)  printf '%s\n' "Extension" "App mobile" "Console › Nhân viên" ;;
    STAFF:*Housekeeper*)   printf '%s\n' "App mobile" ;;
    STAFF:*)               printf '%s\n' "App mobile" "Console › Nhân viên" ;;
  esac
}

# Phan dau trang: CSS + sprite bieu tuong. Khong tai gi tu ngoai, khong phu thuoc JS de doc.
render_head() {
  cat <<'HEAD'
<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>StayFlow Staging</title>
<style>
:root {
  --bg: #f1f7f9; --surface: #ffffff; --surface-2: #f7fafb; --text: #0f172a; --muted: #5b6b7c; --line: #d9e6ea;
  --primary: #186e88; --primary-press: #12566b; --on-primary: #ffffff; --pale: #edf6f8;
  --ok: #00875a; --ok-bg: #ecfdf5; --warn: #c2410c; --warn-bg: #fff7ed; --bad: #dc2626; --bad-bg: #fef2f2;
  --hero-a: #1d7a97; --hero-b: #0f4a5c; --shadow: 0 1px 2px rgba(15, 23, 42, .06), 0 6px 18px rgba(24, 110, 136, .10);
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #081318; --surface: #102d36; --surface-2: #0d2630; --text: #e6f0f3; --muted: #9db4bc; --line: #1f4553;
    --primary: #79c6da; --primary-press: #a3d9e6; --on-primary: #06222b; --pale: #194653;
    --ok: #34d399; --ok-bg: #0b3a2d; --warn: #fdba74; --warn-bg: #3b2410; --bad: #f87171; --bad-bg: #3d1717;
    --hero-a: #1b5365; --hero-b: #0a2630; --shadow: none;
  }
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-text-size-adjust: 100%; }
main { display: flex; flex-direction: column; gap: 28px; max-width: 1080px; margin: 0 auto; padding: 16px 16px 48px; }
section { display: flex; flex-direction: column; gap: 12px; }
h1, h2, p, ol, ul { margin: 0; }
h2 { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
a { color: var(--primary); }
code { font: 13px var(--mono); }
:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.sprite { display: none; }
.ic { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.muted { color: var(--muted); font-size: 13px; }

.hero { display: flex; flex-direction: column; gap: 14px; padding: 22px; border-radius: 20px; color: #fff; box-shadow: var(--shadow);
  background: radial-gradient(120% 150% at 100% 0, rgba(255, 255, 255, .20), transparent 55%), linear-gradient(135deg, var(--hero-a), var(--hero-b)); }
.hero a { color: #fff; }
.brand { display: flex; align-items: center; gap: 10px; }
.logo { width: 34px; height: 34px; flex: none; }
.brand h1 { display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 700; }
.env { padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, .35); background: rgba(255, 255, 255, .16); font-size: 11px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; }
.rc { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.tag { font-size: clamp(26px, 7vw, 40px); font-weight: 800; line-height: 1.1; letter-spacing: -.02em; overflow-wrap: anywhere; }
.badge { display: inline-flex; align-items: center; gap: 7px; padding: 3px 11px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, .35); background: rgba(255, 255, 255, .14); font-size: 13px; font-weight: 600; }
.badge::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--st, #cbd5e1); }
.healthy, .ready { --st: #3be0a6; }
.starting, .deploying { --st: #fbbf24; }
.failed, .unhealthy, .stopped, .missing { --st: #ff7a70; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; font-size: 13px; }
.meta code { padding: 1px 6px; border-radius: 6px; background: rgba(255, 255, 255, .16); }
.pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: 999px; background: rgba(255, 255, 255, .16); text-decoration: none; }
.pill:hover { background: rgba(255, 255, 255, .28); }
.pill .ic { width: 14px; height: 14px; }

.steps { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.steps li { display: flex; align-items: flex-start; gap: 12px; padding: 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.n { display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: 50%; background: var(--primary); color: var(--on-primary); font-weight: 700; font-size: 14px; }
.steps b { display: block; }
.steps div > span { display: block; font-size: 13px; line-height: 1.4; color: var(--muted); }

.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
.group-label { margin-top: 4px; font-size: 13px; color: var(--muted); }
.tile { display: flex; align-items: center; gap: 12px; padding: 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); color: inherit; text-decoration: none; transition: border-color .15s, box-shadow .15s, transform .15s; }
.tile:hover { border-color: var(--primary); box-shadow: var(--shadow); transform: translateY(-1px); }
.tile .go { margin-left: auto; color: var(--muted); }
.ico { display: grid; place-items: center; width: 44px; height: 44px; flex: none; border-radius: 12px; background: var(--pale); color: var(--primary); }
.ico .ic { width: 22px; height: 22px; }
.lbl { display: flex; flex-direction: column; min-width: 0; }
.lbl span { font-size: 13px; color: var(--muted); }

.downloads { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); align-items: start; gap: 12px; }
.dl { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.dl-head { display: flex; align-items: center; gap: 12px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px; border-radius: 10px; background: var(--primary); color: var(--on-primary); font-weight: 600; text-decoration: none; }
.btn:hover { background: var(--primary-press); }
.file { font: 12px var(--mono); color: var(--muted); overflow-wrap: anywhere; }
.state { display: inline-flex; align-items: center; align-self: flex-start; gap: 6px; padding: 4px 11px; border-radius: 999px; font-size: 13px; font-weight: 600; }
.state.ok { background: var(--ok-bg); color: var(--ok); }
.state.warn { background: var(--warn-bg); color: var(--warn); }
.state.off { background: var(--surface-2); color: var(--muted); border: 1px solid var(--line); }
.how summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--primary); }
.how ol { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; padding-left: 20px; font-size: 13px; }
.how code { padding: 0 4px; border-radius: 4px; background: var(--pale); }

.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
.pw { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
.filter { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.tab { padding: 5px 13px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
.tab[aria-pressed="true"] { border-color: var(--primary); background: var(--primary); color: var(--on-primary); }
.filter input { flex: 1 1 220px; max-width: 320px; min-width: 0; padding: 6px 13px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--text); font: inherit; font-size: 13px; }
.group { overflow: hidden; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.ghead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 12px 14px; background: var(--surface-2); }
.gname { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; }
.gmeta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
.gmeta a { font-size: 13px; font-weight: 600; }
.rows { list-style: none; padding: 0; }
.acct { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1.2fr) minmax(0, 1.3fr); align-items: center; gap: 6px 14px; padding: 10px 14px; border-top: 1px solid var(--line); }
.who { display: flex; align-items: center; gap: 10px; min-width: 0; }
.kind { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 50%; background: var(--pale); color: var(--primary); }
.id { display: flex; flex-direction: column; min-width: 0; }
.nm { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
.nm b { overflow-wrap: anywhere; }
.apps { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.chip { display: inline-flex; align-items: center; max-width: 100%; padding: 1px 9px; border-radius: 999px; background: var(--pale); color: var(--primary); font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.chip.role { border: 1px solid var(--line); background: var(--surface-2); color: var(--text); font-weight: 500; }
.chip.app { border: 1px solid var(--line); background: transparent; color: var(--muted); font-weight: 500; }
.chip.ext { background: var(--warn-bg); color: var(--warn); }
.empty { padding: 12px 14px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
.copy { justify-self: start; display: inline-flex; align-items: center; gap: 8px; max-width: 100%; padding: 4px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: inherit; font: inherit; cursor: pointer; text-align: left; }
.copy:hover { border-color: var(--primary); }
.copy .val { min-width: 0; font: 13px var(--mono); overflow-wrap: anywhere; user-select: all; }
.copy .ic { color: var(--muted); }
.copy .ck { display: none; color: var(--ok); }
.copy[data-state] .cp { display: none; }
.copy[data-state="done"] { border-color: var(--ok); }
.copy[data-state="done"] .ck { display: inline; }
.copy[data-state="fail"] { border-color: var(--bad); }
.copy[data-state="fail"]::after { content: "Ctrl+C"; font-size: 11px; font-weight: 700; color: var(--bad); }
.pw .copy { background: var(--pale); }

.qa { display: flex; flex-direction: column; gap: 10px; padding: 20px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); line-height: 1.5; }
.qa h2 { margin-top: 14px; font-size: 18px; letter-spacing: 0; text-transform: none; color: var(--text); }
.qa h2:first-child { margin-top: 0; }
.qa h3 { margin-top: 8px; font-size: 15px; }
.qa ul, .qa ol { display: flex; flex-direction: column; gap: 6px; margin: 0; padding-left: 22px; }
.qa ul.checks { list-style: none; padding-left: 0; }
.qa .checks label { display: flex; align-items: flex-start; gap: 10px; }
.qa .checks input { flex: none; width: 16px; height: 16px; margin-top: 3px; accent-color: var(--primary); }
.qa .checks ol, .qa .checks ul { margin-top: 4px; padding-left: 48px; }
.qa code { padding: 0 4px; border-radius: 4px; background: var(--pale); }

@media (max-width: 760px) {
  .acct { grid-template-columns: minmax(0, 1fr); }
  .apps { justify-content: flex-start; }
}
@media (prefers-reduced-motion: reduce) {
  .tile { transition: none; }
  .tile:hover { transform: none; }
}
</style>
</head>
<body>
<svg class="sprite" aria-hidden="true" focusable="false">
<symbol id="i-logo" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="currentColor" fill-opacity=".2"/><path d="M11 8h5a8 8 0 0 1 0 16h-5z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="17" cy="16" r="1.8" fill="currentColor"/></symbol>
<symbol id="i-owner" viewBox="0 0 24 24"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 9h4a1 1 0 0 1 1 1v11"/><path d="M2 21h20"/><path d="M8 8h3M8 12h3M8 16h3"/></symbol>
<symbol id="i-staff" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2c2.7.2 4.5 2.1 4.5 5.1"/></symbol>
<symbol id="i-agency" viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/></symbol>
<symbol id="i-admin" viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></symbol>
<symbol id="i-phone" viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></symbol>
<symbol id="i-mail" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/></symbol>
<symbol id="i-api" viewBox="0 0 24 24"><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/></symbol>
<symbol id="i-box" viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/></symbol>
<symbol id="i-plane" viewBox="0 0 24 24"><path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4 18-7z"/></symbol>
<symbol id="i-down" viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M4 20h16"/></symbol>
<symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></symbol>
<symbol id="i-out" viewBox="0 0 24 24"><path d="M7 17L17 7M8 7h9v9"/></symbol>
</svg>
<main>
HEAD
}

# Hanh vi nho cho trang: chep email/mat khau, loc tai khoan. Khong co JS thi trang van day du.
render_script() {
  cat <<'SCRIPT'
<script>
(() => {
  const legacyCopy = (button) => {
    const range = document.createRange();
    range.selectNodeContents(button.querySelector('.val'));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    try { return document.execCommand('copy'); } catch { return false; }
  };
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-copy]');
    if (!button) return;
    let state = 'done';
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
    } catch {
      state = legacyCopy(button) ? 'done' : 'fail';
    }
    button.dataset.state = state;
    setTimeout(() => { delete button.dataset.state; }, 2000);
  });

  const bar = document.querySelector('[data-filter]');
  if (!bar) return;
  const search = bar.querySelector('input');
  const tabs = [...bar.querySelectorAll('[data-tab]')];
  const groups = [...document.querySelectorAll('[data-group]')];
  let active = 'all';
  const apply = () => {
    const query = search.value.trim().toLowerCase();
    for (const group of groups) {
      const inTab = active === 'all' || group.dataset.group === active;
      let shown = 0;
      for (const row of group.querySelectorAll('li')) {
        row.hidden = !(inTab && row.textContent.toLowerCase().includes(query));
        if (!row.hidden) shown += 1;
      }
      group.hidden = !inTab || (query !== '' && shown === 0);
    }
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      active = tab.dataset.tab;
      for (const other of tabs) other.setAttribute('aria-pressed', String(other === tab));
      apply();
    });
  }
  search.addEventListener('input', apply);
  bar.hidden = false;
})();
</script>
SCRIPT
}

# render_hero <tag> <trang thai> <commit> <nguoi chay>: ten moi truong, trang thai, commit, gio cap nhat.
# Chua co moi truong thi chi co dong "chua co".
render_hero() {
  local tag="$1" st="$2" sha="$3" actor="$4" name run
  printf '<header class="hero">\n'
  printf '<div class="brand"><svg class="logo" aria-hidden="true"><use href="#i-logo"/></svg><h1>StayFlow <span class="env">Staging</span></h1></div>\n'
  if [ -z "$tag" ]; then
    printf '<div class="rc"><span class="tag">Chưa có môi trường nào</span></div>\n'
  else
    printf '<div class="rc"><span class="tag">%s</span><span class="badge %s">%s</span></div>\n' "$(esc "$tag")" "$(esc "$st")" "$(esc "$st")"
  fi
  printf '<div class="meta">'
  [ -z "$sha" ] || printf '<span title="%s">commit <code>%s</code></span>' "$(esc "$sha")" "$(esc "${sha:0:7}")"
  [ -z "$actor" ] || printf '<span>bởi %s</span>' "$(esc "$actor")"
  printf '<span>Cập nhật %s</span>' "$(date '+%Y-%m-%d %H:%M %Z' | html)"
  for name in run_url ci_run_url; do
    run=$(meta_value "$META_FILE" "$name")
    [ -z "$run" ] || printf '<a class="pill" href="%s">%s%s</a>' "$(esc "$run")" \
      "$([ "$name" = run_url ] && echo 'Workflow' || echo 'CI release')" "$(icon out)"
  done
  printf '</div>\n</header>\n'
}

# Ba buoc dau tien cua QA, mot dong.
render_start() {
  local mailpit; mailpit=$(esc "$(port_url "$MAILPIT_UI_PORT")")
  cat <<START
<section>
<h2>Bắt đầu cho QA</h2>
<ol class="steps">
<li><span class="n">1</span><div><b>Bật Tailscale</b><span>Máy tính và điện thoại. Link chỉ mở được trong Tailnet.</span></div></li>
<li><span class="n">2</span><div><b>Đăng nhập</b><span>Email và <a href="#accounts">mật khẩu chung</a> ở mục Tài khoản.</span></div></li>
<li><span class="n">3</span><div><b>Nhập OTP</b><span>Mã 6 số ở <a href="$mailpit">Mailpit</a>; staging không gửi mail thật.</span></div></li>
</ol>
<p class="muted">Một môi trường (rc mới nhất), giữ DB, media và khoá qua các rc. Chỉ down.sh xoá dữ liệu.</p>
</section>
START
}

# tile <bieu tuong> <tieu de> <mot dong> <url>
tile() {
  printf '<a class="tile" href="%s"><span class="ico">%s</span><span class="lbl"><b>%s</b><span>%s</span></span>%s</a>\n' \
    "$(esc "$4")" "$(icon "$1")" "$(esc "$2")" "$(esc "$3")" "$(icon out go)"
}

# Cac app QA mo ra: moi app mot o; console tach rieng vi cung mot origin, bon trang dang nhap.
render_apps() {
  printf '<section>\n<h2>Ứng dụng</h2>\n<p class="group-label">Console (web)</p>\n<div class="tiles">\n'
  tile owner  "Owner"     "Chủ khách sạn"        "$(console_url)/login"
  tile staff  "Nhân viên" "Nhân viên văn phòng"  "$(console_url)/login/staff"
  tile agency "Agency"    "Đại lý khách sạn"     "$(console_url)/login/agency"
  tile admin  "Admin"     "Quản trị hệ thống"    "$(admin_url)/login/admin"
  printf '</div>\n<p class="group-label">Khách và công cụ</p>\n<div class="tiles">\n'
  tile phone  "PWA khách"     "Khách quét QR check-in"       "$(guest_url)"
  tile mail   "Mailpit · OTP" "Mã OTP; mail không gửi thật"  "$(port_url "$MAILPIT_UI_PORT")"
  tile api    "API"           "Extension và app gọi vào đây" "$(api_url)/api"
  printf '</div>\n<p class="group-label">App mobile (nhân viên)</p>\n<div class="tiles">\n'
  tile phone  "Android"       "Google Play · tham gia internal testing" "$PLAY_INTERNAL_TEST_URL"
  tile plane  "iOS"           "TestFlight · tester nội bộ"              "$TESTFLIGHT_APP_URL"
  printf '</div>\n</section>\n'
}

# copy_button <gia tri> <nhan HTML>: bam la chep <gia tri> (JS o render_script).
copy_button() {
  printf '<button type="button" class="copy" data-copy="%s" title="Bấm để chép"><span class="val">%s</span>%s%s</button>' \
    "$(esc "$1")" "$2" "$(icon copy cp)" "$(icon check ck)"
}

# account_row <loai> <email> <ten> <vai tro> <khach san>: mot dong tai khoan.
account_row() {
  local kind="$1" email="$2" name="$3" role="$4" hotels="$5" label sub='' app apps='' icon_name
  case "$kind" in
    OWNER)  label=Owner;  icon_name=owner ;;
    AGENCY) label=''; icon_name=agency; [ -z "$hotels" ] || sub="Quản lý: $hotels" ;;
    STAFF)  label="${role:-$kind}"; icon_name=staff ;;
    ADMIN)  label="${role:-$kind}"; icon_name=admin ;;
    *) return 0 ;;
  esac
  while IFS= read -r app; do
    apps+="<span class=\"chip app\">$(esc "$app")</span>"
  done < <(account_apps "$kind" "$role")
  printf '<li class="acct">\n<div class="who"><span class="kind">%s</span><div class="id"><div class="nm"><b>%s</b>' "$(icon "$icon_name")" "$(esc "$name")"
  [ -z "$label" ] || printf '<span class="chip role">%s</span>' "$(esc "$label")"
  printf '</div>'
  [ -z "$sub" ] || printf '<span class="muted">%s</span>' "$(esc "$sub")"
  printf '</div></div>\n%s\n<div class="apps">%s</div>\n</li>\n' "$(copy_button "$email" "$(esc "$email")")" "$apps"
}

# account_group <ma nhom> <tieu de HTML> <meta HTML> <cac dong>: mot khung khach san / agency / admin.
account_group() {
  printf '<div class="group" data-group="%s">\n<div class="ghead"><div class="gname">%s</div><div class="gmeta">%s</div></div>\n' "$(esc "$1")" "$2" "$3"
  if [ -n "$4" ]; then printf '<ul class="rows">\n%s</ul>\n' "$4"; else printf '<p class="empty">Chưa có tài khoản.</p>\n'; fi
  printf '</div>\n'
}

# render_accounts <accounts.tsv> <guest url>: tai khoan cua moi truong, nhom theo khach san.
# Cot (xem accounts.sql): HOTEL ma|ten|PMS|so phong; OWNER/STAFF/AGENCY/ADMIN email|ten|vai tro|khach san|ma khach san.
render_accounts() {
  local file="$1" guest="$2" password kind label a b c d e i j id pms rows tabs='' groups='' orphans=''
  local -a c1 c2 c3 c4 c5 c6 placed
  [ -f "$file" ] || return 0
  password=$(awk -F '\t' '$1 == "PASSWORD" { print $2; exit }' "$file")
  # Tab la khoang trang voi `read`: hai tab lien nhau bi gop, cot rong lam lech cot sau.
  while IFS=$'\037' read -r kind a b c d e; do
    c1+=("$kind"); c2+=("$a"); c3+=("$b"); c4+=("$c"); c5+=("$d"); c6+=("$e")
  done < <(tr '\t' '\037' < "$file")
  for i in "${!c1[@]}"; do
    [ "${c1[i]}" = HOTEL ] || continue
    id="${c2[i]}"
    rows=''
    for j in "${!c1[@]}"; do
      case "${c1[j]}" in OWNER|STAFF) ;; *) continue ;; esac
      # So ma chinh xac: ten khach san co the chua ma cua khach san khac.
      [[ " ${c6[j]} " == *" $id "* ]] || continue
      rows+="$(account_row "${c1[j]}" "${c2[j]}" "${c3[j]}" "${c4[j]}" "${c5[j]}")"$'\n'
      placed[j]=1
    done
    case "${c4[i]}" in
      # Khong co profile PMS = PMS goc StayFlow (#284).
      StayFlow|'') pms='<span class="chip">PMS StayFlow</span>' ;;
      *)      pms="<span class=\"chip ext\">PMS ngoài</span>" ;;
    esac
    tabs+="<button type=\"button\" class=\"tab\" data-tab=\"$(esc "$id")\" aria-pressed=\"false\">$(esc "${c3[i]}")</button>"
    groups+="$(account_group "$id" \
      "<b>$(esc "${c3[i]}")</b><span class=\"muted\">$(esc "$id")</span>" \
      "$pms<span class=\"chip role\">$(esc "${c5[i]}") phòng</span><a href=\"$(esc "$guest/checkin?accommodation=$id")\">Khai báo trước</a>" \
      "$rows")"$'\n'
  done
  for kind in AGENCY ADMIN; do
    case "$kind" in AGENCY) label=Agency ;; ADMIN) label=Admin ;; esac
    rows=''
    for j in "${!c1[@]}"; do
      [ "${c1[j]}" = "$kind" ] || continue
      rows+="$(account_row "$kind" "${c2[j]}" "${c3[j]}" "${c4[j]}" "${c5[j]}")"$'\n'
    done
    [ -n "$rows" ] || continue
    tabs+="<button type=\"button\" class=\"tab\" data-tab=\"${kind,,}\" aria-pressed=\"false\">$label</button>"
    groups+="$(account_group "${kind,,}" "<b>$label</b>" '' "$rows")"$'\n'
  done
  # Owner/Staff khong gan voi khach san nao trong danh sach: van phai thay duoc.
  for j in "${!c1[@]}"; do
    case "${c1[j]}" in OWNER|STAFF) ;; *) continue ;; esac
    [ -z "${placed[j]:-}" ] || continue
    orphans+="$(account_row "${c1[j]}" "${c2[j]}" "${c3[j]}" "${c4[j]}" "${c5[j]}")"$'\n'
  done
  if [ -n "$orphans" ]; then
    tabs+='<button type="button" class="tab" data-tab="other" aria-pressed="false">Khác</button>'
    groups+="$(account_group other '<b>Khác</b><span class="muted">chưa gắn khách sạn</span>' '' "$orphans")"$'\n'
  fi
  printf '<section id="accounts" class="accounts">\n<div class="head"><h2>Tài khoản</h2>'
  [ -z "$password" ] || printf '<div class="pw"><span>Mật khẩu chung</span>%s</div>' "$(copy_button "$password" "<code>$(esc "$password")</code>")"
  printf '</div>\n'
  if [ -z "$groups" ]; then
    printf '<p class="muted">Chưa có tài khoản.</p>\n</section>\n'
    return 0
  fi
  printf '<div class="filter" data-filter hidden>\n<div class="tabs" role="group" aria-label="Lọc theo khách sạn"><button type="button" class="tab" data-tab="all" aria-pressed="true">Tất cả</button>%s</div>\n' "$tabs"
  printf '<input type="search" placeholder="Tìm email, tên, vai trò" aria-label="Tìm tài khoản" autocomplete="off">\n</div>\n'
  printf '%s' "$groups"
  printf '<p class="muted">App ở mỗi dòng chỉ là gợi ý: không app nào chặn theo vai trò. Quyền thật theo vai trò, và một số quyền chỉ có khi nhân viên đã vào ca.</p>\n</section>\n'
}

# download_card <bieu tuong> <tieu de> <phu de> <than HTML> <cac buoc cai HTML, rong thi khong co "Cach cai">
download_card() {
  printf '<article class="dl">\n<div class="dl-head"><span class="ico">%s</span><div class="lbl"><b>%s</b><span>%s</span></div></div>\n%s\n' \
    "$(icon "$1")" "$(esc "$2")" "$(esc "$3")" "$4"
  [ -z "$5" ] || printf '<details class="how"><summary>Cách cài</summary><ol>%s</ol></details>\n' "$5"
  printf '</article>\n'
}

# download_button <ten file trong downloads/>
download_button() {
  printf '<a class="btn" href="downloads/%s" download>%s<span>Tải về</span></a><span class="file">%s</span>' \
    "$(esc "$1")" "$(icon down)" "$(esc "$1")"
}

# render_downloads: chi extension (zip); app mobile la link store o render_apps.
render_downloads() {
  local file name extension=''
  for file in "$DOWNLOADS_DIR"/*; do
    [ -f "$file" ] || continue
    name=$(basename "$file")
    [[ "$name" =~ $DOWNLOAD_NAME_RE ]] || continue
    extension+="$(download_button "$name")"
  done
  printf '<section>\n<h2>Tải về</h2>\n<div class="downloads">\n'
  download_card box "Extension" "Chrome · lễ tân" "${extension:-<span class=\"state off\">Chưa có file</span>}" \
    '<li>Giải nén file zip.</li><li>Mở <code>chrome://extensions</code>, bật <b>Developer mode</b>, chọn <b>Load unpacked</b> và trỏ vào thư mục vừa giải nén (có <code>manifest.json</code> ngay bên trong).</li><li>Đăng nhập chọn <b>Nhân viên</b>. Owner chưa dùng được extension trên staging.</li>'
  printf '</div>\n</section>\n'
}

# Caller holds the host lock. Sinh lai index.html (tmp + mv cung thu muc) va file cong.
refresh_index() {
  local tag st sha
  mkdir -p "$DOWNLOADS_DIR"
  chmod 755 "$PUBLIC_DIR" "$DOWNLOADS_DIR"
  write_ports
  {
    render_head
    tag=$(meta_value "$META_FILE" tag)
    if [ -n "$tag" ]; then
      st=$(meta_value "$META_FILE" status)
      [ "$st" = ready ] && st=$(env_state)
      sha=$(meta_value "$META_FILE" sha)
      render_hero "$tag" "$st" "$sha" "$(meta_value "$META_FILE" actor)"
      render_start
      render_qa
      render_apps
      render_downloads
      render_accounts "$ACCOUNTS_FILE" "$(guest_url)"
    else
      render_hero '' '' '' ''
      # Mailpit chay rieng voi rc, van giu thu sau down: van phai mo duoc.
      printf '<section>\n<h2>Công cụ</h2>\n<div class="tiles">\n'
      tile mail "Mailpit · OTP" "Hộp thư staging; vẫn giữ thư sau khi tắt rc" "$(port_url "$MAILPIT_UI_PORT")"
      printf '</div>\n</section>\n'
    fi
    printf '</main>\n'
    render_script
    printf '</body>\n</html>\n'
  } > "$PUBLIC_DIR/.index.html.tmp"
  chmod 644 "$PUBLIC_DIR/.index.html.tmp"
  mv -f "$PUBLIC_DIR/.index.html.tmp" "$PUBLIC_DIR/index.html"
}

# Image staging khong con container nao dung, va khong phai image cua meta hien
# tai, thi xoa: may test dung chung. Giu image cua meta de chay lai duoc khi
# container bi xoa tay.
prune_images() {
  local used image repository
  used=$(docker ps -a --format '{{.Image}}' 2>/dev/null || true)
  used+=$'\n'"$(meta_value "$META_FILE" image)"$'\n'"$(meta_value "$META_FILE" pwa_image)"$'\n'"$(meta_value "$META_FILE" console_image)"
  for repository in $IMAGE_REPOSITORIES; do
    docker image ls --format '{{.Repository}}:{{.Tag}}' "$repository" 2>/dev/null | while read -r image; do
      [ -n "$image" ] || continue
      grep -qxF "$image" <<< "$used" && continue
      docker image rm "$image" >/dev/null 2>&1 && info "đã xoá image $image" || warn "không xoá được image $image"
    done
  done
}

# Caller holds the host lock. Xoa moi truong: container, volume (DB, media), state, file tai ve.
# Docker loi thi giu state de thu lai. Xoa theo ten project (nhan compose), khong qua compose file
# cua ban dang deploy: moi truong cu chua co khoa ma file moi bat buoc (`:?`) van phai xoa duoc.
delete_environment() {
  if [ -d "$ENV_DIR" ]; then
    [ -f "$ENV_FILE" ] || { warn "Thiếu $ENV_FILE; cần kiểm tra thủ công"; return 1; }
    docker compose -p "$PROJECT" down -v --remove-orphans || { warn "Xoá môi trường lỗi; giữ cấu hình để thử lại"; return 1; }
    rm -rf -- "$ENV_DIR" || return 1
  fi
  clear_downloads
  ok "đã xoá môi trường (container, volume, cấu hình, file tải về)"
}

# Moi truong kieu cu: project stayflow-stg-<slug>, state envs/<slug>, cong ngau nhien.
# Xoa bang ten project (Compose tim theo label), ke ca volume. Caller holds the lock.
remove_legacy_environments() {
  local env_dir slug project volume
  [ -d "$LEGACY_ENVS_DIR" ] || return 0
  for env_dir in "$LEGACY_ENVS_DIR"/*/; do
    [ -d "$env_dir" ] || continue
    slug=$(basename "$env_dir")
    [[ "$slug" =~ ^[0-9]+-[0-9]+-[0-9]+-rc-[0-9]+$ ]] || { warn "envs/$slug: tên lạ, bỏ qua"; continue; }
    project="stayflow-stg-$slug"
    info "xoá môi trường kiểu cũ $slug"
    docker compose -p "$project" down -v --remove-orphans || die "Không xoá được $project; xử lý tay rồi chạy lại"
    for volume in $(docker volume ls -q --filter "label=com.docker.compose.project=$project"); do
      docker volume rm "$volume" >/dev/null || die "Không xoá được volume $volume"
    done
    rm -rf -- "$env_dir"
  done
  rmdir "$LEGACY_ENVS_DIR" 2>/dev/null || true
  clear_downloads
}
