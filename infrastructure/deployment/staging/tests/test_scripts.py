"""Script regression tests. Docker, SSH and the registry are stubbed; no real containers are modified."""
import fcntl
import hashlib
import http.server
import io
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import threading
import unittest
import zipfile

SOURCE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE.parents[2] / "infrastructure/ci"))
from lib import versions  # noqa: E402
HEX = "a" * 64
SHA = "b" * 40
BACKEND = "registry/phucbruh/stayflow-backend@sha256:" + HEX
PWA = "registry/phucbruh/stayflow-pwa@sha256:" + "d" * 64
CONSOLE = "registry/phucbruh/stayflow-console@sha256:" + "e" * 64
HOST = "https://stg.example.ts.net"
REQUIRED_ENV = ("OPENROUTER_API_KEY=k\nCHATBOT_ENCRYPTION_KEY=e\nDIFLOW_BASE_URL=http://diflow:8080\n"
                "DIFLOW_ACCESS_TOKEN=t\nDIFLOW_BOTTLENECK_ALERT_TOKEN=a\n"
                'FCM_CREDENTIALS_JSON={"type":"service_account"}\n'
                "NOTIFICATION_GUEST_WEB_PUSH_VAPID_SUBJECT=mailto:ops@example.test\n")
REQUIRED_KEYS = [line.split("=", 1)[0] for line in REQUIRED_ENV.splitlines()]


def zip_bytes(names, version="0.1.6.5200"):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in names:
            archive.writestr(name, json.dumps({"version": version}) if name.endswith("manifest.json") else "{}")
    return buffer.getvalue()


def account_group(index, code):
    """HTML of one account group on the index: a hotel id, agency, admin or other."""
    start = index.index(f'<div class="group" data-group="{code}">')
    end = index.find('<div class="group" data-group="', start + 1)
    return index[start:] if end < 0 else index[start:end]


def account_row(index, copy_value):
    """HTML of one account row, found by the value its copy button puts on the clipboard."""
    end = index.index(f'data-copy="{copy_value}"')
    return index[index.rindex('<li class="acct">', 0, end):index.index("</li>", end)]


class Scripts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.root = root
        # The layout of the staging-ops checkout: the scripts import the shared CI code by path (infrastructure/ci/lib).
        self.scripts = root / "infrastructure/deployment/staging"
        shutil.copytree(SOURCE, self.scripts, ignore=shutil.ignore_patterns("tests", "__pycache__"))
        shutil.copytree(SOURCE.parents[1] / "ci/lib", root / "infrastructure/ci/lib", ignore=shutil.ignore_patterns("__pycache__"))
        (self.scripts / "seeds").mkdir()
        (self.scripts / "seeds/V0_1_17__seed_dev_test_data.sql").write_text(
            "-- Password for every account below: Seed-<pw>! (PBKDF2).\nBEGIN; COMMIT;")
        self.files("v0.1.6-rc.1")
        self.state = root / "state"
        self.state.mkdir()
        # Default location: host configuration beside .env, outside the rc's env/.
        self.backend_env = self.state / "backend.staging.env"
        self.backend_env.write_text(REQUIRED_ENV)
        self.backend_env.chmod(0o600)
        (self.state / ".env").write_text(
            "STAYFLOW_STAGING_BIND=127.0.0.1\nSTAYFLOW_STAGING_PUBLIC_HOST=stg.example.ts.net\n"
            "STAYFLOW_STAGING_MAIL_NETWORK=test-mail\nHEALTH_WAIT_SECONDS=2\n"
            "STAYFLOW_STAGING_LIVEKIT_NODE_IP=100.64.0.9\n")
        bin_dir = root / "bin"
        bin_dir.mkdir()
        docker = bin_dir / "docker"
        docker.write_text("""#!/usr/bin/env bash
set -eu
printf '%s\\n' "$*" >> "$CALLS"
case "$1 ${2:-}" in
  'info '*) [ "${FAIL:-}" != info ] ;;
  'image inspect') [ "${FAIL:-}" != image ] ;;
  'image ls') printf '%s\\n' stayflow-stg-backend:sha256-unused ;;
  'image rm') exit 0 ;;
  'ps '*) exit 0 ;;
  'inspect '*) if [ "${FAIL:-}" = health ]; then echo unhealthy; else echo healthy; fi ;;
  'volume ls')
    [ "${FAIL:-}" != volume ] || exit 1
    if [[ "$*" == *'project=stayflow-stg' ]]; then
      if [ "${FAIL:-}" = orphan ]; then echo stayflow-stg_pgdata; fi
      if [ "${FAIL:-}" = orphan_media ]; then echo stayflow-stg_media; fi
    else printf '%s\\n' legacy_pgdata; fi ;;
  'volume rm') exit 0 ;;
  'exec '*)
    case " $* " in
      *' stat '*) if [ "${FAIL:-}" = stale ]; then echo 1; else stat -c %i "$STAYFLOW_STAGING_DIR/public"; fi; exit 0 ;;
    esac
    input=$(cat)
    printf 'stdin %s\\n' "$(printf '%s' "$input" | head -n 1)" >> "$CALLS"
    if [[ "$input" == 'SELECT NOT EXISTS'* ]]; then
      if [ "${FAIL:-}" = catalog ]; then exit 1; fi
      if [ "${FAIL:-}" = catalog_result ]; then echo invalid
      elif [ -f "$DB_STATE" ]; then echo f; else echo t; fi
      exit 0
    fi
    case " $* " in
      *' -At '*) [ "${FAIL:-}" != accounts ] || exit 1
        printf 'HOTEL\\tdev-hotel-a\\tSông Hàn <b>\\tStayFlow\\t30\\n'
        printf 'HOTEL\\tdev-hotel-b\\tAn Nhiên\\tEXTERNAL\\t20\\n'
        printf 'HOTEL\\tdev-hotel-c\\tMộc Lam\\t\\t0\\n'
        printf 'HOTEL\\tdev-hotel-d\\tAnnex (dev-hotel-a)\\t\\t5\\n'
        printf 'OWNER\\ttung@x.vn\\tTùng\\t\\tSông Hàn (dev-hotel-a)\\tdev-hotel-a\\n'
        printf 'OWNER\\tlost@x.vn\\tLạc\\t\\t\\t\\n'
        printf 'STAFF\\tthu@x.vn\\tThư\\tReceptionist\\tSông Hàn (dev-hotel-a)\\tdev-hotel-a\\n'
        printf 'STAFF\\thoa@x.vn\\tHoa\\tHousekeeper\\tSông Hàn (dev-hotel-a)\\tdev-hotel-a\\n'
        printf 'STAFF\\tkim@x.vn\\tKim\\tHousekeeper\\tAnnex (dev-hotel-a) (dev-hotel-d)\\tdev-hotel-d\\n'
        printf 'STAFF\\ta"b@x.vn\\tEve <img src=x>\\tManager\\tAn Nhiên (dev-hotel-b)\\tdev-hotel-b\\n'
        printf 'AGENCY\\tdai@x.vn\\tĐại Lý\\t\\tAn Nhiên (dev-hotel-b), Sông Hàn (dev-hotel-a)\\tdev-hotel-b dev-hotel-a\\n'
        printf 'ADMIN\\tduy@x.vn\\tDuy\\tADMIN\\t\\n' ;;
      *) [ "${FAIL:-}" != seed ] || exit 1; touch "$DB_STATE" ;;
    esac ;;
  'compose '*) case " $* " in
    *' run '*) printf 'candidate-image %s\\n' "${IMAGE:-from-state}" >> "$CALLS"
      [ "${FAIL:-}" != preflight ] && [ "${FAIL:-}" != clock ] ;;
    *' down '*) [ "${FAIL:-}" != down ] ;;
    *' up '*) [ "${FAIL:-}" != up ] ;;
  esac ;;
  'network '*|'logs '*) exit 0 ;;
  *) exit 99 ;;
esac
""")
        docker.chmod(0o755)
        # Smoke qua gateway: /api tra 401, goc tra 302, trang tra 200; FAIL=route gia lap route hong.
        curl = bin_dir / "curl"
        curl.write_text("""#!/usr/bin/env bash
url="${@: -1}"
printf 'curl %s\\n' "$url" >> "$CALLS"
if [[ "$url" == */app-updates/releases/* ]]; then
  data=''; prev=''
  for arg in "$@"; do [ "$prev" != --data ] || data="$arg"; prev="$arg"; done
  printf 'argv %s\\n' "$*" >> "$CALLS"
  printf 'data %s\\nstdin %s\\n' "$data" "$(cat)" >> "$CALLS"
  if [ "${FAIL:-}" = release ]; then echo 401; else echo 200; fi
elif [ "${FAIL:-}" = route ]; then echo 502
elif [[ "$url" == */api/* ]]; then echo 401
elif [[ "$url" =~ :[0-9]+/$ ]]; then echo 302
else echo 200; fi
""")
        curl.chmod(0o755)
        self.bin = bin_dir
        self.calls = root / "calls"
        # The runner's own step files (GITHUB_OUTPUT, GITHUB_ENV, ...) never reach a script under test: a test that writes to
        # them would change the CI job running it. A test that needs one sets its own.
        inherited = {key: value for key, value in os.environ.items() if not key.startswith("GITHUB_")}
        self.env = dict(inherited, STAYFLOW_STAGING_DIR=str(self.state), NO_COLOR="1",
                        PATH=str(bin_dir) + ":" + os.environ["PATH"], CALLS=str(self.calls), DB_STATE=str(root / "db-populated"))

    def files(self, tag):
        folder = self.scripts / "files"
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir()
        (folder / f"stayflow-extension-{tag}.zip").write_bytes(b"zip-" + tag.encode())

    def run_script(self, name, *args, fail="", ok=True):
        result = subprocess.run(["bash", str(self.scripts / (name + ".sh")), *args],
                                env=dict(self.env, FAIL=fail), capture_output=True, stdin=subprocess.DEVNULL)
        output = (result.stdout + result.stderr).decode(errors="replace")
        self.assertEqual(result.returncode == 0, ok, output)
        return output

    def up(self, *extra, tag="v0.1.6-rc.1", sha=SHA, backend=BACKEND, fail="", ok=True):
        return self.run_script(
            "up-env", "--tag", tag, "--sha", sha, "--backend", backend, "--pwa", PWA, "--console", CONSOLE,
            "--run-url", "http://100.95.210.7:3000/phucbruh/stayflow/actions/runs/7",
            "--ios-build", "11.5123", "--android-build", "3294", "--extension-build", "0.1.6.5200",
            *extra, fail=fail, ok=ok)

    def rc_state(self):
        folder = self.state / "env"
        return sorted(p.name for p in folder.iterdir()) if folder.exists() else []

    def meta(self):
        return dict(line.split("=", 1) for line in (self.state / "env/meta").read_text().splitlines())

    def index(self):
        return (self.state / "public/index.html").read_text()

    def downloads(self):
        return sorted(p.name for p in (self.state / "public/downloads").iterdir())

    def test_config_fixed_ports_and_redeploy_keeps_db(self):
        self.up()
        folder = self.state / "env"
        secrets = (folder / ".secrets").read_bytes()
        meta = self.meta()
        self.assertEqual((meta["tag"], meta["sha"], meta["status"]), ("v0.1.6-rc.1", SHA, "ready"))
        self.assertEqual(meta["image"], "stayflow-stg-backend:sha256-" + HEX)
        self.assertEqual(meta["pwa_image"], "stayflow-stg-pwa:sha256-" + "d" * 64)
        self.assertEqual(meta["console_digest"], CONSOLE)
        env = (folder / ".env").read_text()
        for line in ("API_PORT=14001", "PWA_PORT=14002", "CONSOLE_PORT=14003", "ADMIN_PORT=14005", "STAGING_PROJECT=stayflow-stg",
                     f"GUEST_APP_URL={HOST}:14002/guest", f"CONSOLE_URL={HOST}:14003/console",
                     f"MAIL_LOGO_URL={HOST}:14001/api/support/mail/stayflow-logo.png",
                     f"OTP_MAIL_LOGO_URL={HOST}:14001/api/authentication/mail/stayflow-logo.png",
                     f"BACKEND_ENV_FILE={self.backend_env}", "STAGING_MAIL_FROM=v0-1-6-rc-1@staging.example.test",
                     "MAIL_NETWORK=test-mail", "STAGING_PUBLIC_SCHEME=https",
                     "PWA_IMAGE=stayflow-stg-pwa:sha256-" + "d" * 64):
            self.assertIn(line + "\n", env)
        self.assertNotIn("OPENROUTER", env)  # host file stays the only copy of the key
        self.assertIn("STAGING_DELIVERY_ENABLED=true\n", env)
        self.assertIn(f"LIVEKIT_URL=wss://stg.example.ts.net:14001/livekit\n", env)
        for key in ("LIVEKIT_API_KEY=API", "LIVEKIT_API_SECRET="):
            self.assertIn("\n" + key, secrets.decode())
        self.assertIn("GATEWAY_TEMPLATE=" + str(folder / "gateway.conf.template"), env)
        digest = hashlib.sha256((folder / "gateway.conf.template").read_bytes()).hexdigest()
        self.assertIn("GATEWAY_CONFIG_HASH=" + digest + "\n", env)
        calls = self.calls.read_text()
        self.assertIn("-p stayflow-stg up -d", calls)
        for url in ("14001/api/authentication/me", "14002/", "14002/guest", "14002/api/authentication/me",
                    "14003/", "14003/console/login", "14003/api/authentication/me",
                    "14005/", "14005/api/authentication/me"):
            self.assertIn("curl http://127.0.0.1:" + url + "\n", calls)
        self.assertEqual((self.state / "ports").read_text().split(),
                         ["12025", "14000", "14001", "14002", "14003", "14005", "14004/tcp"])
        self.assertIn("LIVEKIT_RTC_PORT=14004\n", env)
        self.assertIn("\nLIVEKIT_NODE_IP=100.64.0.9\n", env)
        index = self.index()
        for url in (f"{HOST}:14003/console/login", f"{HOST}:14003/console/login/staff",
                    f"{HOST}:14003/console/login/agency", f"{HOST}:14005/console/login/admin",
                    f"{HOST}:14002/guest", f"{HOST}:14001/api", f"{HOST}:12025", "v0.1.6-rc.1", SHA):
            self.assertIn(url, index)
        self.assertNotIn(f"{HOST}:14003/console/login/admin", index)
        self.assertIn(f"commit <code>{SHA[:7]}</code>", index)
        self.assertIn('href="downloads/stayflow-extension-v0.1.6-rc.1.zip" download', index)
        self.assertNotIn(".apk", index)
        self.assertIn("image rm stayflow-stg-backend:sha256-unused", calls)
        # Same rc again: DB, secrets and seed kept; no `down -v`.
        self.up()
        self.assertEqual(secrets, (folder / ".secrets").read_bytes())
        self.assertEqual(meta["created_at"], self.meta()["created_at"])
        calls = self.calls.read_text()
        self.assertNotIn(" down ", calls)
        execs = [line for line in calls.splitlines() if line.startswith("exec -i")]
        self.assertEqual(len([line for line in execs if " -At " not in line]), 1)  # catalog only, once per empty DB
        self.assertEqual(len([line for line in execs if " -At " in line]), 4)  # emptiness and accounts on both deploys

    def test_each_rc_announces_its_own_builds_to_the_staging_backend_with_a_token_kept_out_of_argv(self):
        self.up()
        calls = self.calls.read_text()
        api = "http://127.0.0.1:14001/api/configuration/app-updates/releases/"
        self.assertEqual([line[len("curl " + api):] for line in calls.splitlines() if line.startswith("curl " + api)],
                         ["ANDROID", "IOS", "EXTENSION"])
        bodies = [json.loads(line[5:]) for line in calls.splitlines() if line.startswith("data ")]
        self.assertEqual(bodies, [
            {"version": "0.1.6", "build": "3294", "url": "https://play.google.com/apps/internaltest/4701629027082032595"},
            {"version": "0.1.6", "build": "11.5123", "url": "itms-beta://beta.itunes.apple.com/v1/app/6819527962"},
            {"version": "0.1.6", "build": "0.1.6.5200",
             "url": f"{HOST}:14000/downloads/stayflow-extension-v0.1.6-rc.1.zip"}])
        env = (self.state / "env/.env").read_text()
        token = next(line.split("=", 1)[1] for line in env.splitlines() if line.startswith("APP_RELEASE_PUBLISH_TOKEN="))
        self.assertRegex(token, r"^[0-9a-f]{48}$")
        self.assertEqual(calls.count(f'stdin header = "Authorization: Bearer {token}"'), 3)
        self.assertFalse(any(token in line for line in calls.splitlines() if line.startswith("argv ")))
        self.assertNotIn("APP_RELEASE_PUBLISH_TOKEN", (self.state / "env/.secrets").read_text())
        # A new deploy has a new token; the backend never needs the old one.
        self.up()
        env = (self.state / "env/.env").read_text()
        self.assertNotIn(f"APP_RELEASE_PUBLISH_TOKEN={token}\n", env)
        self.assertEqual(self.meta()["status"], "ready")

    def test_a_refused_announcement_fails_the_deploy(self):
        output = self.up(fail="release", ok=False)
        self.assertIn("không nhận thông báo bản mới ANDROID (HTTP 401)", output)
        self.assertEqual(self.meta()["status"], "failed")

    def test_builds_to_announce_are_required_and_well_formed(self):
        base = ["--tag", "v0.1.6-rc.1", "--sha", SHA, "--backend", BACKEND, "--pwa", PWA, "--console", CONSOLE]
        good = {"--ios-build": "11.5123", "--android-build": "3294", "--extension-build": "0.1.6.5200"}
        for name, bad in (("--ios-build", "12"), ("--ios-build", ""), ("--android-build", "0"),
                          ("--android-build", "1;id"), ("--extension-build", "0.1"), ("--extension-build", "0.1.6.x")):
            with self.subTest(name=name, bad=bad):
                values = dict(good, **{name: bad})
                args = base + [item for pair in values.items() for item in pair]
                self.assertIn(name, self.run_script("up-env", *args, ok=False))
        self.assertFalse(self.calls.exists())

    def test_new_rc_keeps_db_media_and_all_secrets(self):
        self.up()
        secrets = (self.state / "env/.secrets").read_bytes()
        self.assertEqual(self.downloads(), ["stayflow-extension-v0.1.6-rc.1.zip"])
        downloads_inode = (self.state / "public/downloads").stat().st_ino
        public_inode = (self.state / "public").stat().st_ino
        self.files("v0.1.6-rc.2")
        self.calls.unlink()
        self.up(tag="v0.1.6-rc.2")
        calls = self.calls.read_text()
        self.assertNotIn(" down ", calls)
        self.assertNotIn("volume rm", calls)
        self.assertIn("StagingFlywayPreflight", calls)
        self.assertLess(calls.index(" run "), calls.index(" up -d"))
        self.assertEqual(self.meta()["tag"], "v0.1.6-rc.2")
        self.assertEqual(secrets, (self.state / "env/.secrets").read_bytes())
        self.assertEqual(len([l for l in calls.splitlines() if l.startswith("exec -i") and " -At " not in l]), 0)
        # Files replaced one by one; the bind-mounted directories are never replaced.
        self.assertEqual(self.downloads(), ["stayflow-extension-v0.1.6-rc.2.zip"])
        self.assertEqual((self.state / "public/downloads").stat().st_ino, downloads_inode)
        self.assertEqual((self.state / "public").stat().st_ino, public_inode)
        self.assertNotIn("v0.1.6-rc.1", self.index())
        self.assertNotIn(".ipa", self.index())
        self.assertEqual(self.backend_env.read_text(), REQUIRED_ENV)  # a new rc keeps the hand-filled file
        # A changed commit also preserves data and goes through validation.
        self.calls.unlink()
        self.up(tag="v0.1.6-rc.2", sha="c" * 40)
        self.assertNotIn(" down ", self.calls.read_text())
        self.assertIn("StagingFlywayPreflight", self.calls.read_text())
        self.assertEqual(secrets, (self.state / "env/.secrets").read_bytes())

    def test_mobile_apps_are_store_links_not_download_cards(self):
        self.up()
        index = self.index()
        downloads = index.split("<h2>Tải về</h2>")[1].split("</section>")[0]
        self.assertEqual(downloads.count('<article class="dl">'), 1)  # extension only
        apps = index.split("<h2>Ứng dụng</h2>")[1].split("</section>")[0]
        # Fixed opt-in link of the app's Play internal testing track, whatever the build; iOS opens TestFlight.
        self.assertIn('<a class="tile" href="https://play.google.com/apps/internaltest/4701629027082032595">', apps)
        self.assertIn('<a class="tile" href="https://apps.apple.com/app/testflight/id899247664">', apps)

    def test_a_signed_aab_is_never_a_staging_download(self):
        self.files("v0.1.6-rc.1")
        (self.scripts / "files/stayflow-staff-v0.1.6-rc.1.aab").write_bytes(b"signed")
        self.up(ok=False)
        self.assertFalse((self.state / "public/downloads/stayflow-staff-v0.1.6-rc.1.aab").exists())

    def test_a_signed_ipa_is_never_a_staging_download(self):
        self.files("v0.1.6-rc.1")
        (self.scripts / "files/stayflow-staff-v0.1.6-rc.1.ipa").write_bytes(b"signed")
        self.up(ok=False)
        self.assertFalse((self.state / "public/downloads/stayflow-staff-v0.1.6-rc.1.ipa").exists())

    def test_a_staging_apk_is_never_a_download(self):
        self.files("v0.1.6-rc.1")
        (self.scripts / "files/stayflow-staff-v0.1.6-rc.1.apk").write_bytes(b"apk")
        self.up(ok=False)
        self.assertFalse((self.state / "public/downloads/stayflow-staff-v0.1.6-rc.1.apk").exists())

    def test_missing_required_files_or_backend_env_fail_before_compose(self):
        (self.scripts / "files/stayflow-extension-v0.1.6-rc.1.zip").unlink()
        self.up(ok=False)
        self.files("v0.1.6-rc.1")
        (self.scripts / "files/bad name.zip").write_bytes(b"x")
        self.up(ok=False)
        self.files("v0.1.6-rc.1")
        self.backend_env.write_text(REQUIRED_ENV.replace("OPENROUTER_API_KEY=k", "OPENROUTER_API_KEY="))
        self.assertIn("OPENROUTER_API_KEY", self.up(ok=False))
        self.backend_env.write_text(REQUIRED_ENV)
        self.backend_env.chmod(0o644)
        self.assertIn("chmod 600", self.up(ok=False))
        self.backend_env.chmod(0o600)
        for key in REQUIRED_KEYS:
            self.backend_env.write_text("".join(l + "\n" for l in REQUIRED_ENV.splitlines() if not l.startswith(key + "=")))
            self.assertIn(f"thiếu hoặc để rỗng: {key} ", self.up(ok=False) + " ")
        self.backend_env.write_text("RECAPTCHA_SECRET_KEY=r\n")
        self.assertIn("thiếu hoặc để rỗng: " + " ".join(REQUIRED_KEYS), self.up(ok=False))  # every gap at once
        self.backend_env.unlink()
        self.up(ok=False)
        self.assertNotIn("compose", self.calls.read_text() if self.calls.exists() else "")
        self.assertEqual(self.rc_state(), [])

    def refuse_before_changes(self, *cases):
        """Each (host file, message, value that must not be printed) stops a new rc before the running environment changes."""
        self.up()
        before = (self.state / "env/.secrets").read_bytes()
        self.files("v0.1.6-rc.2")
        for text, expected, secret in cases:
            with self.subTest(expected=expected, host_file=text[:70]):
                self.backend_env.write_bytes(text.encode())
                self.calls.unlink()
                output = self.up(tag="v0.1.6-rc.2", ok=False)
                self.assertIn(expected, output)
                if secret:
                    self.assertNotIn(secret, output)
                calls = self.calls.read_text()
                self.assertNotIn(" down ", calls)
                self.assertNotIn(" up ", calls)
                self.assertEqual(self.meta()["tag"], "v0.1.6-rc.1")
                self.assertEqual((self.state / "env/.secrets").read_bytes(), before)

    def test_blank_values_are_refused_as_compose_reads_them_before_environment_changes(self):
        # `KEY=""`, `KEY=''` and whitespace all reach the container as an empty value.
        message = "thiếu hoặc để rỗng: {} ("
        cases = [(REQUIRED_ENV.replace("OPENROUTER_API_KEY=k", "OPENROUTER_API_KEY=" + form),
                  message.format("OPENROUTER_API_KEY"), None)
                 for form in ('""', "''", "   ", '"  "', "'  '", '"\\n"')]
        for key in REQUIRED_KEYS[1:-1]:
            line = next(l for l in REQUIRED_ENV.splitlines() if l.startswith(key + "="))
            cases.append((REQUIRED_ENV.replace(line, key + "=''"), message.format(key), None))
        # The last assignment wins, as in compose: a valid line followed by an empty one is empty.
        cases.append((REQUIRED_ENV + "DIFLOW_ACCESS_TOKEN=\n", message.format("DIFLOW_ACCESS_TOKEN"), None))
        # Interpolating an unset variable is empty too, so the file alone cannot show the value.
        cases.append((REQUIRED_ENV.replace("OPENROUTER_API_KEY=k", "OPENROUTER_API_KEY=$SENTINEL_UNSET"),
                      "nội suy (bọc nháy đơn): OPENROUTER_API_KEY", "SENTINEL_UNSET"))
        self.refuse_before_changes(*cases)

    def test_cr_characters_in_the_host_file_are_refused_before_environment_changes(self):
        self.refuse_before_changes(
            (REQUIRED_ENV.replace("\n", "\r\n"), "ký tự CR", None),
            (REQUIRED_ENV.replace("OPENROUTER_API_KEY=k", "OPENROUTER_API_KEY=k\r"), "ký tự CR", None))

    def test_fcm_credentials_must_be_a_service_account_json_object(self):
        message = "không phải JSON service account: FCM_CREDENTIALS_JSON"
        self.refuse_before_changes(*[
            (REQUIRED_ENV.replace('{"type":"service_account"}', bad), message, "SENTINEL")
            for bad in ("{not json", "[]", '"text"', "null", "{}", '{"type":"authorized_user"}', "SENTINEL-plain-text")])

    def test_every_gap_in_the_host_file_is_listed_at_once(self):
        text = (REQUIRED_ENV.replace("OPENROUTER_API_KEY=k", "OPENROUTER_API_KEY=''")
                .replace('{"type":"service_account"}', "[]"))
        self.refuse_before_changes((
            text, "thiếu hoặc để rỗng: OPENROUTER_API_KEY; không phải JSON service account: FCM_CREDENTIALS_JSON", None))

    def test_a_validator_that_cannot_run_refuses_instead_of_accepting(self):
        self.up()
        validator = self.bin / "python3"
        validator.write_text("#!/bin/sh\nexit 1\n")
        validator.chmod(0o755)
        self.files("v0.1.6-rc.2")
        self.calls.unlink()
        self.assertIn("Không kiểm được", self.up(tag="v0.1.6-rc.2", ok=False))
        self.assertNotIn(" down ", self.calls.read_text())
        self.assertEqual(self.meta()["tag"], "v0.1.6-rc.1")

    def test_a_host_file_compose_reads_differently_from_a_plain_grep_is_accepted(self):
        # Quoting, export, spaces around `=`, trailing comments and a multi-line quoted JSON give the value compose gives.
        self.backend_env.write_text(
            "# staging\n\nexport OPENROUTER_API_KEY=\"k\"\nCHATBOT_ENCRYPTION_KEY='e'   # own key\n"
            "DIFLOW_BASE_URL=http://diflow:8080\nDIFLOW_ACCESS_TOKEN = \"t\"\nDIFLOW_BOTTLENECK_ALERT_TOKEN=a#b\n"
            "FCM_CREDENTIALS_JSON='{\"type\":\"service_account\",\n \"private_key\":\"-----BEGIN\\nX\"}'\n"
            "NOTIFICATION_GUEST_WEB_PUSH_VAPID_SUBJECT=mailto:ops@example.test\n")
        self.up()
        self.backend_env.write_text(REQUIRED_ENV.replace(
            'FCM_CREDENTIALS_JSON={"type":"service_account"}', 'FCM_CREDENTIALS_JSON="{\\"type\\":\\"service_account\\"}"'))
        self.up()

    def test_deliberate_exclusions_are_neither_required_nor_refused(self):
        # Apple PushToTalk, reCAPTCHA and MISA are not required; a copy of prod's lines for them is harmless.
        self.backend_env.write_text(REQUIRED_ENV + "RECAPTCHA_SECRET_KEY=r\nAPPLE_PTT_TEAM_ID=t\n"
                                    "CHATBOT_MODEL=m\nEINVOICE_MISA_WEBAPP_SANDBOX_URL=https://misa.example\n")
        self.up()

    def test_keys_staging_sets_itself_are_refused_in_the_host_file(self):
        compose = (self.scripts / "docker-compose.backend.yml").read_text()
        for line in ("FCM_ENABLED=true", "CHATBOT_ENABLED=false", "APPLE_PTT_ENABLED=true",
                     "NOTIFICATION_GUEST_WEB_PUSH_ENABLED=false", "GUEST_DATA_PROTECTION_KEY=prod",
                     "NOTIFICATION_GUEST_WEB_PUSH_VAPID_PRIVATE_KEY=prod", "LIVEKIT_API_SECRET=prod",
                     "SPRING_MAIL_HOST=smtp.example", "AUTHENTICATION_EMAIL_FROM=x@example"):
            key = line.split("=", 1)[0]
            with self.subTest(key=key):
                self.assertIn(f"      {key}: ", compose)
                self.backend_env.write_text(REQUIRED_ENV + line + "\n")
                output = self.up(ok=False)
                self.assertIn("khoá staging tự đặt/tự sinh, xoá khỏi file: " + key, output)
                self.assertNotIn(line.split("=", 1)[1], output.replace(key, ""))
        self.backend_env.write_text(REQUIRED_ENV + "FCM_ENABLED=true\nLIVEKIT_API_KEY=k\n")
        self.assertIn("xoá khỏi file: FCM_ENABLED LIVEKIT_API_KEY", self.up(ok=False))
        self.assertNotIn("compose", self.calls.read_text() if self.calls.exists() else "")

    def test_vapid_subject_must_be_a_contact(self):
        for subject in ("ops@example.test", "http://example.test", "mailto:", "https://"):
            with self.subTest(subject=subject):
                self.backend_env.write_text(REQUIRED_ENV.replace("mailto:ops@example.test", subject))
                self.assertIn("VAPID_SUBJECT phải là mailto:", self.up(ok=False))
        self.backend_env.write_text(REQUIRED_ENV.replace("mailto:ops@example.test", "https://room.example.test"))
        self.up()

    def test_mailpit_host_and_port_must_be_set(self):
        for line in ("STAYFLOW_STAGING_MAIL_HOST=-mailpit", "STAYFLOW_STAGING_MAIL_PORT=0",
                     "STAYFLOW_STAGING_MAIL_PORT=70000", "STAYFLOW_STAGING_MAIL_PORT=smtp",
                     "STAYFLOW_STAGING_MAIL_NETWORK=bad/net"):
            with self.subTest(line=line):
                with (self.state / ".env").open("a") as file:
                    file.write(line + "\n")
                self.assertIn(line.split("=", 1)[0], self.up(ok=False))
                self.assertIn(line.split("=", 1)[0], self.run_script("up-mailpit", ok=False))
                (self.state / ".env").write_text("".join(
                    l + "\n" for l in (self.state / ".env").read_text().splitlines() if l != line))
        self.assertNotIn("compose", self.calls.read_text() if self.calls.exists() else "")
        with (self.state / ".env").open("a") as file:
            file.write("STAYFLOW_STAGING_MAIL_HOST=mail.sink\nSTAYFLOW_STAGING_MAIL_PORT=2525\n")
        self.up()
        env = (self.state / "env/.env").read_text()
        self.assertIn("\nMAIL_HOST=mail.sink\nMAIL_PORT=2525\n", env)

    def test_guest_web_push_keys_are_persistent_and_in_the_backend_format(self):
        import base64
        self.up()
        secrets = dict(line.split("=", 1) for line in (self.state / "env/.secrets").read_text().splitlines())
        public = base64.urlsafe_b64decode(secrets["NOTIFICATION_GUEST_WEB_PUSH_VAPID_PUBLIC_KEY"] + "=")
        self.assertEqual((len(public), public[0]), (65, 4))  # uncompressed P-256 point
        private = base64.b64decode(secrets["NOTIFICATION_GUEST_WEB_PUSH_VAPID_PRIVATE_KEY"], validate=True)
        derived = subprocess.run(["openssl", "pkey", "-inform", "DER", "-pubout", "-outform", "DER"],
                                 input=private, capture_output=True, check=True).stdout
        self.assertEqual(derived[-65:], public)  # the pair belongs together
        self.assertEqual(len(base64.b64decode(secrets["NOTIFICATION_GUEST_WEB_PUSH_ENCRYPTION_KEY"], validate=True)), 32)
        self.files("v0.1.6-rc.2")
        before = (self.state / "env/.secrets").read_bytes()
        self.up(tag="v0.1.6-rc.2")
        self.assertEqual(before, (self.state / "env/.secrets").read_bytes())

    def test_missing_established_keys_are_never_regenerated(self):
        self.up()
        secrets = self.state / "env/.secrets"
        original = secrets.read_text()
        for key in ("NOTIFICATION_GUEST_WEB_PUSH_ENCRYPTION_KEY", "GUEST_DATA_PROTECTION_KEY", "LIVEKIT_API_SECRET"):
            damaged = "".join(line + "\n" for line in original.splitlines() if not line.startswith(key + "="))
            secrets.write_text(damaged)
            self.calls.unlink()
            output = self.up(ok=False)
            self.assertIn(key, output)
            self.assertEqual(secrets.read_text(), damaged)
            self.assertNotIn(" up ", self.calls.read_text())
        secrets.write_text(original)

    def test_new_secret_generation_is_atomic(self):
        failing = self.bin / "openssl"
        failing.write_text('#!/usr/bin/env bash\n[ "${1:-}" = ecparam ] && exit 1\n'
                           f'exec {shutil.which("openssl")} "$@"\n')
        failing.chmod(0o755)
        self.up(ok=False)
        self.assertFalse((self.state / "env/.secrets").exists())
        self.assertFalse((self.state / "env/.secrets.tmp").exists())

    def test_legacy_environments_require_explicit_down(self):
        legacy = self.state / "envs/0-1-11-rc-2"
        legacy.mkdir(parents=True)
        (legacy / ".secrets").write_text("legacy")
        self.up(ok=False)
        self.assertTrue(legacy.exists())
        self.assertNotIn(" down ", self.calls.read_text())
        self.run_script("down")
        self.assertFalse(legacy.exists())
        self.assertIn(" down -v", self.calls.read_text())

    def test_accounts_on_index(self):
        self.up()
        accounts = self.state / "env/accounts.tsv"
        self.assertEqual(accounts.stat().st_mode & 0o777, 0o600)
        self.assertTrue(accounts.read_text().startswith("PASSWORD\tSeed-<pw>!\n"))
        index = self.index()
        self.assertIn("<h2>Bắt đầu cho QA</h2>", index)
        # The shared password is one copy button, shown once, escaped in both places.
        self.assertEqual(index.count('data-copy="Seed-'), 1)
        self.assertIn('data-copy="Seed-&lt;pw&gt;!"', index)
        self.assertIn('<span class="val"><code>Seed-&lt;pw&gt;!</code></span>', index)
        # Hotels: name escaped, PMS type, rooms, pre-declaration link; accounts grouped under their hotel.
        songhan = account_group(index, "dev-hotel-a")
        self.assertIn("Sông Hàn &lt;b&gt;", songhan)
        self.assertNotIn("Sông Hàn <b>", index)
        self.assertIn("PMS StayFlow", songhan)
        self.assertIn("30 phòng", songhan)
        self.assertIn(f'href="{HOST}:14002/guest/checkin?accommodation=dev-hotel-a">Khai báo trước</a>', songhan)
        for email in ("tung@x.vn", "thu@x.vn", "hoa@x.vn"):
            self.assertIn(f'data-copy="{email}"', songhan)
        self.assertNotIn('data-copy="lost@x.vn"', songhan)
        # A hotel name that contains another hotel's code does not pull its staff there.
        self.assertNotIn('data-copy="kim@x.vn"', songhan)
        self.assertIn('data-copy="kim@x.vn"', account_group(index, "dev-hotel-d"))
        self.assertIn("PMS ngoài", account_group(index, "dev-hotel-b"))
        self.assertNotIn("EXTERNAL", account_group(index, "dev-hotel-b"))
        # No PMS mode is the native StayFlow PMS (#284).
        self.assertIn("PMS StayFlow", account_group(index, "dev-hotel-c"))
        self.assertIn("Chưa có tài khoản.", account_group(index, "dev-hotel-c"))
        # Where each role works.
        receptionist = account_row(index, "thu@x.vn")
        self.assertIn('<span class="chip role">Receptionist</span>', receptionist)
        for app in ("Extension", "App mobile", "Console › Nhân viên"):
            self.assertIn(f'<span class="chip app">{app}</span>', receptionist)
        housekeeper = account_row(index, "hoa@x.vn")
        self.assertIn('<span class="chip app">App mobile</span>', housekeeper)
        self.assertNotIn("Console", housekeeper)
        self.assertIn('<span class="chip role">Owner</span>', account_row(index, "tung@x.vn"))
        # Agency and Admin sit in their own groups; an Owner with no hotel is not lost.
        agency = account_group(index, "agency")
        self.assertIn('data-copy="dai@x.vn"', agency)
        self.assertIn("Quản lý: An Nhiên (dev-hotel-b), Sông Hàn (dev-hotel-a)", agency)
        self.assertIn('<span class="chip app">Console › Agency</span>', agency)
        self.assertIn('data-copy="duy@x.vn"', account_group(index, "admin"))
        self.assertIn('data-copy="lost@x.vn"', account_group(index, "other"))
        for code in ("all", "dev-hotel-a", "dev-hotel-b", "dev-hotel-c", "agency", "admin", "other"):
            self.assertIn(f'data-tab="{code}"', index)
        # Every value is escaped, also inside the copy attribute.
        self.assertIn('data-copy="a&quot;b@x.vn"', index)
        self.assertIn("Eve &lt;img src=x&gt;", index)
        self.assertNotIn("<img", index)
        before = accounts.read_text()
        self.up(fail="accounts")
        self.assertEqual(accounts.read_text(), before)
        self.assertIn("Seed-&lt;pw&gt;!", self.index())

    def test_index_without_accounts_has_no_filter(self):
        self.up()
        (self.state / "env/accounts.tsv").write_text("PASSWORD\tSeed-<pw>!\n")
        self.run_script("up-index")
        index = self.index()
        self.assertIn("Chưa có tài khoản.", index)
        self.assertNotIn('<div class="filter"', index)
        self.assertNotIn('<div class="group"', index)

    def test_seed_failure_retry(self):
        self.up(fail="seed", ok=False)
        self.assertEqual(self.meta()["status"], "failed")
        self.up()
        self.assertEqual(self.meta()["status"], "ready")

    def test_populated_database_never_loads_catalog(self):
        Path(self.env["DB_STATE"]).touch()
        self.up()
        self.assertNotIn("stdin -- Password", self.calls.read_text())

    def test_catalog_query_errors_never_load_catalog(self):
        for failure in ("catalog", "catalog_result"):
            self.up(fail=failure, ok=False)
            self.assertNotIn("stdin -- Password", self.calls.read_text())

    def test_flyway_failure_keeps_every_running_environment_file(self):
        self.up()
        before = {str(p.relative_to(self.state)): p.read_bytes()
                  for p in self.state.rglob("*") if p.is_file()}
        self.files("v0.1.6-rc.2")
        self.calls.unlink()
        candidate = "registry/backend@sha256:" + "c" * 64
        output = self.up(tag="v0.1.6-rc.2", backend=candidate, fail="preflight", ok=False)
        self.assertIn("không repair checksum", output)
        after = {str(p.relative_to(self.state)): p.read_bytes()
                 for p in self.state.rglob("*") if p.is_file()}
        self.assertEqual(before, after)
        calls = self.calls.read_text()
        self.assertIn("candidate-image stayflow-stg-backend:sha256-" + "c" * 64, calls)
        self.assertIn("run --rm --no-deps -T --entrypoint java backend", calls)
        self.assertNotIn(" up ", calls)
        self.assertNotIn(" down ", calls)

    def test_orphan_database_volume_refuses_new_keys(self):
        for failure in ("orphan", "orphan_media", "volume"):
            self.up(fail=failure, ok=False)
            self.assertEqual(self.rc_state(), [])
            self.assertNotIn(" up ", self.calls.read_text())

    def test_clock_recreates_only_backend_and_restores_delivery(self):
        self.up()
        secrets = (self.state / "env/.secrets").read_bytes()
        self.calls.unlink()
        self.run_script("clock", "-P7D")
        env = (self.state / "env/.env").read_text()
        self.assertIn("STAGING_CLOCK_OFFSET=-P7D\nSTAGING_DELIVERY_ENABLED=false\n", env)
        calls = self.calls.read_text()
        self.assertIn("StagingClockPreflight", calls)
        self.assertIn("up -d --no-deps --force-recreate backend", calls)
        self.assertLess(calls.index(" run "), calls.index(" up "))
        self.assertNotIn(" down ", calls)
        self.assertNotIn("exec -i", calls)
        self.up(tag="v0.1.6-rc.2")
        self.assertIn("STAGING_CLOCK_OFFSET=-P7D\n", (self.state / "env/.env").read_text())
        self.run_script("clock")
        self.assertIn("STAGING_CLOCK_OFFSET=\nSTAGING_DELIVERY_ENABLED=true\n", (self.state / "env/.env").read_text())
        self.assertEqual(secrets, (self.state / "env/.secrets").read_bytes())

    def test_clock_preflight_failure_keeps_state_and_backend(self):
        self.up()
        before = (self.state / "env/.env").read_bytes()
        self.calls.unlink()
        self.run_script("clock", "-P32D", fail="clock", ok=False)
        self.assertEqual(before, (self.state / "env/.env").read_bytes())
        self.assertNotIn(" up ", self.calls.read_text())
        for offset in ("", "2026-10-24", "-P1D\nIMAGE=bad", " -P1D"):
            self.run_script("clock", offset, ok=False)
        self.run_script("clock", "-P1D", "extra", ok=False)

    def test_clock_start_and_health_errors_are_reported(self):
        self.up()
        self.run_script("clock", "-P1D", fail="up", ok=False)
        self.run_script("clock", fail="health", ok=False)

    def test_deploy_validates_before_recreating_even_auxiliary_services(self):
        command = (self.scripts / "deploy.sh").read_text().split('case "$COMMAND" in', 2)[-1]
        self.assertLess(command.index("./up-env.sh --tag"), command.index("./up-mailpit.sh"))
        self.assertLess(command.index("./up-env.sh --tag"), command.index("./up-index.sh"))

    def test_the_bundle_carries_every_file_the_host_scripts_read_beside_themselves(self):
        ssh = self.bin / "ssh"
        ssh.write_text('#!/usr/bin/env bash\ncase "${@: -1}" in\n'
                       '  *"docker info"*) echo "$REMOTE" ;;\n'
                       '  "mktemp -d "*) echo "$REMOTE/releases/run.TESTBUNDLE" ;;\n'
                       '  "tar -xf - "*) mkdir -p "$CAPTURE" && tar -xf - -C "$CAPTURE" ;;\n'
                       'esac\n')
        ssh.chmod(0o755)
        captured = self.root / "captured"
        result = self.deploy("down", REMOTE=str(self.root / "remote"), CAPTURE=str(captured))
        self.assertEqual(0, result.returncode, result.stderr)
        # deploy.sh runs on the runner from the staging-ops checkout (render-qa-notes.py stays there); every
        # other script runs on the test host from the bundle.
        wanted = {name for script in self.scripts.glob("*.sh") if script.name != "deploy.sh"
                  for name in re.findall(r"\$DIR/([A-Za-z0-9._-]+\.[a-z]+)", script.read_text())}
        self.assertEqual(set(), {name for name in wanted if not (captured / name).is_file()})

    def test_a_deploy_that_names_no_address_writes_no_step_output(self):
        ssh = self.bin / "ssh"
        ssh.write_text('#!/usr/bin/env bash\ncase "${@: -1}" in\n'
                       '  *"docker info"*) echo "$REMOTE" ;;\n'
                       '  "mktemp -d "*) echo "$REMOTE/releases/run.TESTBUNDLE" ;;\n'
                       '  "tar -xf - "*) cat > /dev/null ;;\n'
                       'esac\n')
        ssh.chmod(0o755)
        output = self.root / "github-output"
        output.write_text("")
        result = self.deploy("down", REMOTE=str(self.root / "remote"), GITHUB_OUTPUT=str(output))
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertEqual("", output.read_text())

    def test_start_and_health_failures(self):
        for failure in ("up", "health", "route"):
            self.up(fail=failure, ok=False)
            self.assertEqual(self.meta()["status"], "failed")
            self.assertIn('class="badge failed">failed</span>', self.index())
        self.up()

    def test_missing_image_changes_nothing(self):
        self.up(fail="image", ok=False)
        self.assertEqual(self.rc_state(), [])

    def test_invalid_inputs(self):
        for tag in ("main", "v0.1.6", "v0.1.6-rc.0", "v01.1.6-rc.1", "v0.1.6-rc.1;id"):
            self.up(tag=tag, ok=False)
        self.up(sha="abc", ok=False)
        self.up(backend="registry/stayflow-backend:latest", ok=False)
        self.up(backend="stayflow-stg-backend:sha256-" + HEX, ok=False)
        self.up("--actor", "a b", ok=False)
        self.up("--ci-run-url", "javascript:alert(1)", ok=False)
        self.up("--ttl", "5", ok=False)
        self.run_script("up-env", "--tag", "v0.1.6-rc.1", "--sha", SHA, "--backend", BACKEND, ok=False)
        (self.scripts / "seeds/V0_1_17__seed_dev_test_data.sql").unlink()
        self.up(ok=False)
        self.assertEqual(self.rc_state(), [])

    def test_the_qa_list_follows_the_running_rc(self):
        (self.scripts / "qa").mkdir()
        (self.scripts / "qa/notes.html").write_text("<h2>Console</h2>\n<ul><li>đặt phòng</li></ul>\n")
        self.up()
        page = (self.state / "public/qa.html").read_text()
        self.assertIn("Cần test · v0.1.6-rc.1", page)
        self.assertIn('<article class="qa">\n<h2>Console</h2>\n<ul><li>đặt phòng</li></ul>\n</article>', page)
        self.assertIn('href="./"', page)
        self.assertIn("Cần test trong bản này", self.index())
        self.assertIn('href="qa.html"', self.index())
        # An rc without its own list must not show the previous rc's list.
        (self.scripts / "qa/notes.html").unlink()
        self.files("v0.1.6-rc.2")
        self.up(tag="v0.1.6-rc.2")
        self.assertFalse((self.state / "public/qa.html").exists())
        self.assertNotIn("Cần test trong bản này", self.index())
        (self.scripts / "qa/notes.html").write_text("<p>rc.3</p>\n")
        self.files("v0.1.6-rc.3")
        self.up(tag="v0.1.6-rc.3")
        self.run_script("down", "v0.1.6-rc.3")
        self.assertFalse((self.state / "public/qa.html").exists())
        self.assertNotIn('href="qa.html"', self.index())

    def test_deploy_renders_the_tag_qa_list_into_the_bundle_before_uploading(self):
        ssh = self.bin / "ssh"
        ssh.write_text('#!/usr/bin/env bash\nprintf "%s\\n" "${@: -1}" >> "$CALLS"\ncase "${@: -1}" in\n'
                       '  *"docker info"*) echo "$REMOTE" ;;\n'
                       '  "mktemp -d "*) echo "$REMOTE/releases/run.TESTBUNDLE" ;;\n'
                       '  "tar -xf - "*) mkdir -p "$CAPTURE" && tar -xf - -C "$CAPTURE" ;;\n'
                       'esac\n')
        ssh.chmod(0o755)
        source = self.root / "source"
        (source / "backend/src/main/resources/db/seeds").mkdir(parents=True)
        (source / "backend/src/main/resources/db/seeds/V0_1_17__seed_dev_test_data.sql").write_text("BEGIN; COMMIT;")
        notes = source / "infrastructure/deployment/staging/qa-notes"
        notes.mkdir(parents=True)
        up = dict(STAGING_IMAGE=BACKEND, STAGING_SHA=SHA, STAGING_SOURCE_DIR=str(source),
                  STAGING_PWA_IMAGE=PWA, STAGING_CONSOLE_IMAGE=CONSOLE, STAGING_FILES_DIR=str(self.scripts / "files"),
                  STAGING_IOS_BUILD="11.5123", STAGING_ANDROID_BUILD="3294", STAGING_EXTENSION_BUILD="0.1.6.5200",
                  REMOTE=str(self.root / "remote"))
        # The notes of another version are not this rc's list.
        (notes / "0.1.5.md").write_text("## Cũ\n")
        captured = self.root / "captured"
        result = self.deploy("up", CAPTURE=str(captured), **up)
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertFalse((captured / "qa/notes.html").exists())
        (notes / "0.1.6.md").write_text("## Console <script>\n- [ ] Tạo đặt phòng\n")
        captured = self.root / "captured-2"
        result = self.deploy("up", CAPTURE=str(captured), **up)
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertEqual((captured / "qa/notes.html").read_text(),
                         "<h2>Console &lt;script&gt;</h2>\n<ul class=\"checks\"><li>\n"
                         "<label><input type=\"checkbox\"><span>Tạo đặt phòng</span></label>\n</li></ul>\n")
        # A list that cannot be rendered stops the deploy before anything reaches the test host.
        (notes / "0.1.6.md").write_bytes(b"\xff\xfe")
        self.calls.unlink()
        result = self.deploy("up", CAPTURE=str(self.root / "captured-3"), **up)
        self.assertNotEqual(0, result.returncode)
        self.assertIn("Cannot render", result.stderr)
        self.assertFalse(self.calls.exists())

    def test_down(self):
        self.up()
        self.run_script("down", "v0.1.6-rc.9")  # another tag: no-op
        self.assertIn("meta", self.rc_state())
        self.run_script("down", "v0.1.6-rc.1", fail="down", ok=False)
        self.assertTrue((self.state / "env/.env").exists())
        downloads_inode = (self.state / "public/downloads").stat().st_ino
        self.run_script("down", "v0.1.6-rc.1")
        self.assertEqual(self.rc_state(), [])
        self.assertEqual(self.backend_env.read_text(), REQUIRED_ENV)  # hand-filled, never deleted
        self.assertEqual(self.downloads(), [])
        self.assertEqual((self.state / "public/downloads").stat().st_ino, downloads_inode)
        self.assertIn("Chưa có môi trường nào", self.index())
        # Mailpit outlives the rc and keeps its mail: still one click away.
        self.assertIn(f'href="{HOST}:12025"', self.index())
        self.run_script("down")
        self.assertIn("Chưa có môi trường nào", self.run_script("ls"))

    def test_lock_blocks_all_mutations(self):
        with (self.state / ".staging.lock").open("w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.up(ok=False)
            self.run_script("down", ok=False)
            self.run_script("clock", "-P1D", ok=False)
            self.run_script("up-mailpit", ok=False)
            self.run_script("up-index", ok=False)
        self.assertFalse(self.calls.exists())

    def test_missing_secrets_are_not_regenerated(self):
        self.up()
        secrets = self.state / "env/.secrets"
        secrets.unlink()
        self.up(ok=False)
        self.assertFalse(secrets.exists())

    def test_missing_config_keeps_state(self):
        self.up()
        (self.state / "env/.env").unlink()
        self.run_script("down", ok=False)
        self.assertTrue((self.state / "env/.secrets").exists())

    def test_index_recreated_when_mount_is_stale(self):
        self.run_script("up-index")
        self.assertNotIn("--force-recreate", self.calls.read_text())
        self.calls.unlink()
        self.assertIn("thư mục cũ", self.run_script("up-index", fail="stale"))
        self.assertIn("index.yml up -d --force-recreate", self.calls.read_text())

    def test_index_escapes_html(self):
        self.up()
        meta = self.state / "env/meta"
        meta.write_text(meta.read_text().replace("actor=", "actor=<script>").replace("\nrun_url=", '\nrun_url=http://x/"onmouseover="a'))
        self.run_script("up-index")
        index = self.index()
        self.assertEqual(index.count("<script>"), 1)  # the page's own inline script
        self.assertNotIn("<script>hqvjet", index)
        self.assertIn("&lt;script&gt;", index)
        self.assertIn('href="http://x/&quot;onmouseover=&quot;a', index)
        self.assertNotIn('onmouseover="', index)

    def test_index_shows_the_environment_status(self):
        self.up()
        meta = self.state / "env/meta"
        meta.write_text(meta.read_text().replace("status=ready", "status=deploying"))
        self.run_script("up-index")
        self.assertIn('<span class="tag">v0.1.6-rc.1</span><span class="badge deploying">deploying</span>', self.index())

    def test_index_is_self_contained(self):
        self.up()
        index = self.index()
        self.assertNotRegex(index, r'<(?:script|link|img|iframe|source)\b[^>]*\b(?:src|href)="(?:https?:)?//')
        self.assertNotIn("@import", index)
        self.assertNotIn("url(", index)
        self.assertEqual(index.count("<script>"), 1)

    def test_urls(self):
        self.assertEqual(self.run_script("urls").splitlines(), [
            f"api_url={HOST}:14001", f"guest_url={HOST}:14002/guest", f"console_url={HOST}:14003/console/login",
            f"index_url={HOST}:14000", f"mailpit_url={HOST}:12025"])

    def deploy(self, *args, **env):
        base = dict(self.env, STAGING_SSH_HOST="100.101.206.97", STAGING_SSH_USER="viet.hq",
                    STAGING_SSH_KEY="test-key", STAGING_SSH_KNOWN_HOSTS="test-host-key",
                    STAGING_TAG="v0.1.6-rc.1")
        return subprocess.run(["bash", str(self.scripts / "deploy.sh"), *args],
                              env=dict(base, **env), capture_output=True, text=True)

    def test_deploy_validation_and_preflight_failure(self):
        ssh = self.bin / "ssh"
        ssh.write_text('#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> "$CALLS"\nexit 255\n')
        ssh.chmod(0o755)
        source = self.root / "source"
        seeds = source / "backend/src/main/resources/db/seeds"
        seeds.mkdir(parents=True)
        up = dict(STAGING_IMAGE=BACKEND, STAGING_SHA=SHA, STAGING_SOURCE_DIR=str(source),
                  STAGING_PWA_IMAGE=PWA, STAGING_CONSOLE_IMAGE=CONSOLE, STAGING_FILES_DIR=str(self.scripts / "files"),
                  STAGING_IOS_BUILD="11.5123", STAGING_ANDROID_BUILD="3294", STAGING_EXTENSION_BUILD="0.1.6.5200")
        self.assertNotEqual(self.deploy("deploy").returncode, 0)
        self.assertNotEqual(self.deploy("publish").returncode, 0)
        for port in ("0", "65536", "22;id"):
            self.assertNotEqual(self.deploy("down", STAGING_SSH_PORT=port).returncode, 0)
        for tag in ("main", "v0.1.6", "v0.1.6-rc.1;id"):
            self.assertNotEqual(self.deploy("down", STAGING_TAG=tag).returncode, 0)
        self.assertNotEqual(self.deploy("up", **up).returncode, 0)  # no seed in source
        (seeds / "V0_1_17__seed_dev_test_data.sql").write_text("BEGIN; COMMIT;")
        self.assertNotEqual(self.deploy("up", **dict(up, STAGING_IMAGE="registry/stayflow-backend:latest")).returncode, 0)
        self.assertNotEqual(self.deploy("up", **dict(up, STAGING_ACTOR="a'b")).returncode, 0)
        for key in ("STAGING_IOS_BUILD", "STAGING_ANDROID_BUILD", "STAGING_EXTENSION_BUILD"):
            self.assertNotEqual(self.deploy("up", **dict(up, **{key: ""})).returncode, 0)
            self.assertNotEqual(self.deploy("up", **dict(up, **{key: "1';id'"})).returncode, 0)
        self.assertNotEqual(self.deploy("up", **dict(up, STAGING_PWA_IMAGE="stayflow-stg-pwa:sha256-" + HEX)).returncode, 0)
        self.assertNotEqual(self.deploy("up", **dict(up, STAGING_CONSOLE_IMAGE="")).returncode, 0)
        empty = self.root / "empty"
        empty.mkdir()
        self.assertNotEqual(self.deploy("up", **dict(up, STAGING_FILES_DIR=str(empty))).returncode, 0)
        self.assertFalse(self.calls.exists())
        result = self.deploy("up", STAGING_SSH_PORT="2222", **up)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No bundle uploaded", result.stderr)
        calls = self.calls.read_text()
        self.assertIn("-p 2222", calls)
        self.assertIn("StrictHostKeyChecking=yes", calls)
        self.assertNotIn("tar -xf", calls)
        self.assertNotIn("pull", calls)  # preflight fails before any image is pulled

    def test_find_evidence_uses_the_tag_ci_code(self):
        source = self.root / "source"
        ci = source / "backend/ci"
        ci.mkdir(parents=True)
        subprocess.run(["git", "init", "-q", str(source)], check=True)
        subprocess.run(["git", "-C", str(source), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-q", "--allow-empty", "-m", "rc"], check=True)
        head = subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip()
        (ci / "policy.py").write_text(
            "MAX_AGE_SECONDS = 86400\n"
            "def fingerprint(ref, cwd):\n    return 'f' * 64\n")
        (ci / "evidence.py").write_text(
            "import os\n"
            "def find_record(identity, rejected):\n"
            "    assert identity == 'f' * 64\n"
            "    if os.environ.get('NO_RECORD'):\n"
            "        rejected.append('v/old.json: fingerprint differs')\n"
            "        return None\n"
            "    return 'v/record.json', {'image': 'r@sha256:' + 'a' * 64, 'run_url': 'http://ci/1',\n"
            "                             'validated_at': '2026-10-12T01:02:03+00:00'}\n"
            "def verify_image(image):\n    open(os.environ['CALLS'], 'a').write('verify ' + image + '\\n')\n")
        output = self.root / "output"
        command = ["python3", "-B", str(self.scripts / "find-evidence.py"), str(source)]
        env = dict(self.env, GITHUB_OUTPUT=str(output))
        result = subprocess.run(command, env=dict(env, NO_RECORD="1"), capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("refused v/old.json: fingerprint differs", result.stderr)
        self.assertIn("rerun CI Backend on the release branch", result.stderr)
        self.assertFalse(output.exists())
        subprocess.run(command, env=env, check=True, capture_output=True)
        self.assertEqual(output.read_text().splitlines(), [
            "sha=" + head, "image=r@sha256:" + "a" * 64, "ci_run_url=http://ci/1",
            "ci_validated_at=2026-10-12T01:02:03+00:00"])
        self.assertIn("verify r@sha256:", self.calls.read_text())
        self.assertFalse(list(source.rglob("__pycache__")))

    def test_find_evidence_gives_the_tag_its_own_shared_lib(self):
        # A tag after the shared CI code brings infrastructure/ci/lib; it must not be shadowed by the staging copy.
        source = self.root / "source"
        ci, lib = source / "backend/ci", source / "infrastructure/ci/lib"
        ci.mkdir(parents=True)
        lib.mkdir(parents=True)
        subprocess.run(["git", "init", "-q", str(source)], check=True)
        subprocess.run(["git", "-C", str(source), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-q", "--allow-empty", "-m", "rc"], check=True)
        (lib / "__init__.py").write_text("")
        (lib / "marker.py").write_text("WHO = 'tag'\n")
        (ci / "policy.py").write_text("MAX_AGE_SECONDS = 86400\ndef fingerprint(ref, cwd):\n    return 'f' * 64\n")
        (ci / "evidence.py").write_text(
            "import os, sys\nfrom pathlib import Path\n"
            "sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'infrastructure/ci'))\n"
            "from lib import marker\n"
            "def find_record(identity, rejected):\n"
            "    return 'v/r.json', {'image': 'r@sha256:' + 'a' * 64, 'run_url': 'http://ci/1', 'validated_at': 'now'}\n"
            "def verify_image(image):\n    open(os.environ['CALLS'], 'a').write('lib ' + marker.WHO + '\\n')\n")
        output = self.root / "output"
        subprocess.run(["python3", "-B", str(self.scripts / "find-evidence.py"), str(source)],
                       env=dict(self.env, GITHUB_OUTPUT=str(output)), check=True, capture_output=True)
        self.assertIn("lib tag", self.calls.read_text())
        self.assertIn("image=r@sha256:", output.read_text())

    def test_scheme_must_be_http_or_https(self):
        with (self.state / ".env").open("a") as file:
            file.write("STAYFLOW_STAGING_PUBLIC_SCHEME=ftp\n")
        self.up(ok=False)

    def test_tunnel_serve_requires_loopback_and_rejects_wildcard(self):
        def tunnel(**env):
            return subprocess.run(["bash", str(self.scripts / "tunnel.sh"), "--once"],
                                  env=dict(self.env, STAYFLOW_TUNNEL_REMOTE="viet.hq@100.101.206.97", **env),
                                  capture_output=True, text=True)
        for bind in ("0.0.0.0", "::", "*"):
            self.assertIn("Từ chối bind", tunnel(STAYFLOW_TUNNEL_BIND=bind, STAYFLOW_TUNNEL_SERVE="0").stderr)
        self.assertIn("127.0.0.1", tunnel(STAYFLOW_TUNNEL_BIND="100.95.210.7").stderr)
        self.assertNotEqual(tunnel(STAYFLOW_TUNNEL_BIND="127.0.0.1", STAYFLOW_TUNNEL_SERVE="yes").returncode, 0)

    def test_wildcard_bind_rejected(self):
        with (self.state / ".env").open("a") as file:
            file.write("STAYFLOW_STAGING_BIND=0.0.0.0\n")
        self.up(ok=False)
        self.assertEqual(self.rc_state(), [])

    def test_gateway_routes_api_before_next_on_every_web_port(self):
        template = (self.scripts / "gateway.conf.template").read_text()
        servers = template.split("server {")[1:]
        self.assertEqual([s.split("listen ")[1].split(";")[0] for s in servers], ["80", "81", "82", "83", "84"])
        for server, app in ((servers[2], "/guest"), (servers[3], "/console"), (servers[4], "/console")):
            self.assertLess(server.index("location /api/"), server.index(f"location {app}/"))
        self.assertIn("location = / { return 302 /guest; }", servers[2])
        self.assertIn("location = / { return 302 /console/login; }", servers[3])
        compose = (self.scripts / "docker-compose.backend.yml").read_text()
        self.assertIn("aliases: [stayflow-api]", compose)
        self.assertIn("${BACKEND_ENV_FILE:?}", compose)
        backend = compose.split("container_name: stayflow-stg-backend\n", 1)[1].split("\n\n", 1)[0]
        # Every prod integration is on; Apple PushToTalk stays off like prod; reCAPTCHA is not wired.
        for key in ("CHATBOT_ENABLED", "PMS_AUTOMATION_ENABLED"):
            self.assertIn(f"      {key}: 'true'\n", backend)
        for key in ("DIFLOW_ENABLED", "FCM_ENABLED", "NOTIFICATION_GUEST_WEB_PUSH_ENABLED"):
            self.assertIn(f"      {key}: ${{STAGING_DELIVERY_ENABLED:-true}}\n", backend)
        self.assertIn("      APPLE_PTT_ENABLED: 'false'\n", backend)
        self.assertNotIn("RECAPTCHA_", backend)
        for key in ("VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "ENCRYPTION_KEY"):
            self.assertIn(f"NOTIFICATION_GUEST_WEB_PUSH_{key}: ${{NOTIFICATION_GUEST_WEB_PUSH_{key}:?}}", backend)
        # Mail only ever reaches Mailpit.
        self.assertIn("SPRING_MAIL_HOST: ${MAIL_HOST:?}", backend)
        self.assertIn("STAYFLOW_DEPLOYMENT_ENVIRONMENT: staging\n", backend)

    def test_only_the_admin_port_carries_the_edge_marker(self):
        template = (self.scripts / "gateway.conf.template").read_text()
        servers = template.split("server {")[1:]
        head = template.split("server {")[0]
        # One variable at http level: a location-level proxy_set_header would drop Host and X-Forwarded-*.
        self.assertIn("proxy_set_header X-StayFlow-Edge $stayflow_marker;", head)
        for server in servers[1:4]:
            self.assertIn('set $stayflow_marker "";', server)
            self.assertNotIn("STAGING_ADMIN_EDGE_SECRET", server)
        admin = servers[4]
        self.assertIn('set $stayflow_marker "${STAGING_ADMIN_EDGE_SECRET}";', admin)
        self.assertNotIn("/guest", admin)
        web = (self.scripts / "docker-compose.web.yml").read_text()
        self.assertIn("STAGING_ADMIN_EDGE_SECRET: ${ADMIN_EDGE_SECRET:?}", web)
        self.assertIn('"${STAGING_BIND}:${ADMIN_PORT:?}:84"', web)
        backend = (self.scripts / "docker-compose.backend.yml").read_text()
        self.assertIn("ADMIN_EDGE_SECRET: ${ADMIN_EDGE_SECRET:?}", backend)

    def test_admin_secret_is_generated_once_for_old_state_and_kept(self):
        self.up()
        secrets = self.state / "env/.secrets"
        before = secrets.read_text()
        self.assertRegex(before, r"(?m)^ADMIN_EDGE_SECRET=[0-9a-f]{64}$")
        # State created before the admin port existed: the secret is added, nothing else changes.
        old = "".join(line for line in before.splitlines(keepends=True) if not line.startswith("ADMIN_EDGE_SECRET="))
        secrets.write_text(old)
        self.up()
        after = secrets.read_text()
        self.assertTrue(after.startswith(old))
        self.assertRegex(after[len(old):], r"^ADMIN_EDGE_SECRET=[0-9a-f]{64}\n$")
        kept = after
        self.up()
        self.assertEqual(kept, secrets.read_text())
        self.assertEqual(oct(secrets.stat().st_mode & 0o777), "0o600")

    def test_livekit_signaling_only_on_the_api_port(self):
        servers = (self.scripts / "gateway.conf.template").read_text().split("server {")[1:]
        api = servers[1]
        self.assertIn("location ~ ^/livekit/(rtc(?:/.*)?|settings)$ {", api)
        self.assertIn("proxy_pass $livekit;", api)
        self.assertIn('proxy_set_header Upgrade $http_upgrade;', api)
        self.assertIn("location /livekit/ { return 404; }", api)
        for server in servers[1:]:
            self.assertIn("location ^~ /api/communication/livekit/ { return 404; }", server)
        for server in servers[2:]:
            self.assertNotIn("livekit:7880", server)
        compose = (self.scripts / "docker-compose.backend.yml").read_text()
        livekit = compose.split("container_name: stayflow-stg-livekit\n", 1)[1].split("\n\n", 1)[0]
        self.assertIn("http://backend:8080/api/communication/livekit/webhook", livekit)
        # Media: ICE TCP on the fixed port only, loopback-bound like every staging port; no UDP published.
        self.assertIn("      - '${STAGING_BIND:?}:${LIVEKIT_RTC_PORT:?}:${LIVEKIT_RTC_PORT:?}/tcp'\n", livekit)
        self.assertIn("tcp_port: ${LIVEKIT_RTC_PORT:?}\n", livekit)
        self.assertIn('node_ip: "${LIVEKIT_NODE_IP:-}"\n', livekit)
        self.assertNotIn("/udp", livekit)

    def test_livekit_media_needs_a_node_ip_or_an_explicit_off(self):
        settings = (self.state / ".env").read_text()
        (self.state / ".env").write_text(settings.replace("STAYFLOW_STAGING_LIVEKIT_NODE_IP=100.64.0.9\n", ""))
        self.assertIn("Thiếu STAYFLOW_STAGING_LIVEKIT_NODE_IP", self.up(ok=False))
        self.assertEqual(self.rc_state(), [])
        (self.state / ".env").write_text(settings.replace("=100.64.0.9", "="))
        self.assertIn("Thiếu STAYFLOW_STAGING_LIVEKIT_NODE_IP", self.up(ok=False))
        (self.state / ".env").write_text(settings.replace("=100.64.0.9", "=off"))
        self.assertIn("off: gọi thoại chỉ có signaling", self.up())
        self.assertIn("\nLIVEKIT_NODE_IP=\n", (self.state / "env/.env").read_text())

    def test_livekit_node_ip_must_be_ipv4(self):
        with (self.state / ".env").open("a") as file:
            file.write("STAYFLOW_STAGING_LIVEKIT_NODE_IP=service-server.ts.net\n")
        self.assertIn("IPv4 Tailnet", self.up(ok=False))
        (self.state / ".env").write_text((self.state / ".env").read_text().replace(
            "STAYFLOW_STAGING_LIVEKIT_NODE_IP=service-server.ts.net", "STAYFLOW_STAGING_LIVEKIT_NODE_IP=100.64.0.7"))
        self.assertNotIn("không có tiếng", self.up())
        self.assertIn("\nLIVEKIT_NODE_IP=100.64.0.7\n", (self.state / "env/.env").read_text())

    def test_tunnel_serves_tcp_ports_as_raw_tcp(self):
        ssh, tailscale = self.bin / "ssh", self.bin / "tailscale"
        ssh.write_text('#!/usr/bin/env bash\nprintf "ssh %s\\n" "$*" >> "$CALLS"\n'
                       'case " $* " in *" cat "*) printf "14001\\n14004/tcp\\nbad\\n" ;; *" -O check "*) '
                       '[ -f "$CALLS.master" ] ;; *" -M "*) : > "$CALLS.master" ;; esac\n')
        tailscale.write_text('#!/usr/bin/env bash\nprintf "tailscale %s\\n" "$*" >> "$CALLS"\n'
                             '[ "$2" = status ] && echo \'{"TCP": {"14009": {"TCPForward": "127.0.0.1:14009"}}}\'\n'
                             'true\n')
        for tool in (ssh, tailscale):
            tool.chmod(0o755)
        env = dict(self.env, STAYFLOW_TUNNEL_REMOTE="viet.hq@100.101.206.97", STAYFLOW_TUNNEL_BIND="127.0.0.1",
                   STAYFLOW_TUNNEL_CONTROL=str(self.root / "control"), STAYFLOW_TUNNEL_TAILSCALE=str(tailscale))
        once = subprocess.run(["bash", str(self.scripts / "tunnel.sh"), "--once"], env=env,
                              capture_output=True, text=True)
        self.assertEqual(once.stdout.split("\n")[1:3], ["  127.0.0.1:14001  ->  viet.hq@100.101.206.97:127.0.0.1:14001",
                                                        "  127.0.0.1:14004  ->  viet.hq@100.101.206.97:127.0.0.1:14004/tcp"])
        loop = subprocess.Popen(["bash", str(self.scripts / "tunnel.sh")], env=dict(env, STAYFLOW_TUNNEL_POLL="60"),
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            for _ in range(100):
                if self.calls.exists() and "--tcp=14009 off" in self.calls.read_text():
                    break
                time.sleep(0.1)
        finally:
            os.killpg(loop.pid, signal.SIGKILL)  # also the poll sleep
            loop.wait(timeout=10)
        calls = self.calls.read_text()
        self.assertIn("-O forward -L 127.0.0.1:14004:127.0.0.1:14004 ", calls)
        self.assertIn("tailscale serve --bg --yes --tcp=14004 tcp://127.0.0.1:14004\n", calls)
        self.assertIn("tailscale serve --bg --yes --https=14001 http://127.0.0.1:14001\n", calls)
        self.assertIn("tailscale serve --yes --tcp=14009 off\n", calls)  # stale raw TCP serve is removed
        self.assertNotIn("bad", calls)


class Release(unittest.TestCase):
    """fetch-release.py against a local HTTP package registry."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.source = root / "source"
        subprocess.run(["git", "init", "-q", str(self.source)], check=True)
        subprocess.run(["git", "-C", str(self.source), "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-q", "--allow-empty", "-m", "rc"], check=True)
        rev = lambda ref: subprocess.check_output(["git", "-C", str(self.source), "rev-parse", ref], text=True).strip()
        self.sha, self.tree = rev("HEAD"), rev("HEAD^{tree}")
        self.packages = root / "packages"
        self.version = self.packages / self.sha
        self.version.mkdir(parents=True)

        class Quiet(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *args):
                pass
        directory = str(self.packages)
        self.server = http.server.ThreadingHTTPServer(
            ("127.0.0.1", 0), lambda *a, **k: Quiet(*a, directory=directory, **k))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.out = root / "out"
        self.output = root / "github-output"
        self.summary = root / "summary"

    def publish(self, extension=("manifest.json", "popup.html"), drop=(), **overrides):
        blobs = {"extension.zip": zip_bytes(extension)}
        for name, data in blobs.items():
            (self.version / name).write_bytes(data)
        entry = lambda name: {"file": name, "sha256": hashlib.sha256(blobs[name]).hexdigest()}
        manifest = {"schema": 1, "sha": self.sha, "tree": self.tree, "pwa_image": PWA, "console_image": CONSOLE,
                    "extension": entry("extension.zip"),
                    "ipa": {"fingerprint": HEX, "sha256": HEX, "build_number": "11.5123"},
                    "testflight": {"build_number": "11.5123", "uploaded_at": "2026-10-28T00:00:00+00:00"},
                    "aab": {"fingerprint": HEX, "sha256": HEX, "version_code": "3294"},
                    "play_internal": {"version_code": "3294", "uploaded_at": "2026-10-28T00:00:00+00:00"}}
        manifest.update(overrides)
        for key in drop:
            del manifest[key]
        (self.version / "manifest.json").write_text(json.dumps(manifest))

    def fetch(self, ok=True, **env):
        result = subprocess.run(
            ["python3", "-I", "-B", str(SOURCE / "fetch-release.py"), str(self.source), str(self.out)],
            env=dict(os.environ, STAGING_TAG="v0.1.6-rc.1", REGISTRY="registry",
                     RELEASE_FRONTEND_URL=f"http://127.0.0.1:{self.server.server_port}/",
                     GITHUB_OUTPUT=str(self.output), GITHUB_STEP_SUMMARY=str(self.summary), **env),
            capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, ok, result.stdout + result.stderr)
        return result.stdout + result.stderr

    def test_complete_release(self):
        self.publish()
        self.fetch()
        self.assertEqual(sorted(p.name for p in self.out.iterdir()), [
            "stayflow-extension-v0.1.6-rc.1.zip"])
        self.assertEqual(self.output.read_text().splitlines(),
                         [f"pwa_image={PWA}", f"console_image={CONSOLE}", "ios=TestFlight STAGING build 11.5123",
                          "android=Google Play internal STAGING versionCode 3294",
                          "ios_build=11.5123", "android_build=3294", "extension_build=0.1.6.5200"])
        self.assertFalse(self.summary.exists())

    def test_a_manifest_without_a_delivered_store_build_is_refused(self):
        for key in ("testflight", "play_internal", "ipa", "aab"):
            for how in (dict(drop=(key,)), {key: None}):
                with self.subTest(key=key, how=how):
                    shutil.rmtree(self.out, ignore_errors=True)
                    self.publish(**how)
                    self.assertIn("manifest has no" if key in ("testflight", "play_internal") else "must name the", self.fetch(ok=False))
                    self.assertFalse(self.output.exists())
                    self.assertFalse(self.summary.exists())

    def test_the_extension_build_is_the_version_of_its_own_manifest(self):
        for version in ("0.1", "0.1.6.x", "", "1.2.3.4.5"):
            with self.subTest(version=version):
                shutil.rmtree(self.out, ignore_errors=True)
                blob = zip_bytes(("manifest.json",), version)
                self.publish()
                (self.version / "extension.zip").write_bytes(blob)
                manifest = json.loads((self.version / "manifest.json").read_text())
                manifest["extension"]["sha256"] = hashlib.sha256(blob).hexdigest()
                (self.version / "manifest.json").write_text(json.dumps(manifest))
                self.assertIn("extension manifest version", self.fetch(ok=False))
                self.assertFalse(self.output.exists())

    def test_nested_extension_zip_is_rejected(self):
        self.publish(extension=("chrome-mv3/manifest.json", "chrome-mv3/popup.html"))
        self.assertIn("must be FLAT", self.fetch(ok=False))

    def test_rejections(self):
        self.assertIn("no release manifest", self.fetch(ok=False))
        cases = [dict(sha="c" * 40), dict(tree="c" * 40), dict(schema=2), dict(pwa_image="registry/pwa:latest"),
                 dict(console_image="other/console@sha256:" + HEX),
                 dict(extension={"file": "../x.zip", "sha256": HEX}),
                 dict(extension={"file": "extension.zip", "sha256": HEX}),
                 dict(testflight={"build_number": "12", "uploaded_at": "now"}),
                 dict(testflight={"build_number": "11.1", "uploaded_at": "now"}),
                 dict(play_internal={"version_code": "3293", "uploaded_at": "now"}),
                 dict(play_internal={"version_code": "x", "uploaded_at": "now"}, aab={"version_code": "x"})]
        for overrides in cases:
            shutil.rmtree(self.out, ignore_errors=True)
            self.publish(**overrides)
            self.fetch(ok=False)
        self.assertFalse(self.output.exists())


class RcTagGrammar(unittest.TestCase):
    """The bash rc-tag checks accept and reject exactly what the Python grammar of the same rule does."""
    TAGS = ("v0.1.6-rc.1", "v10.20.30-rc.12", "v0.0.0-rc.9999", "v9999.9999.9999-rc.1", "v0.1.6-rc.0", "v0.1.6", "v0.1.6-rc.",
            "v01.1.6-rc.1", "v0.1.6-rc.01", "v0.1.6-rc.10000", "v10000.1.6-rc.1", "v0.1.6-rc.1\n", "v0.1.6-rc.1 ", " v0.1.6-rc.1",
            "v0.1-rc.1", "v0.1.6.7-rc.1", "x0.1.6-rc.1", "v0.1.6-RC.1", "v0.1.6-rc.1-x", "../v0.1.6-rc.1", "v0.1.6-rc.1/..", "", "v-1.1.1-rc.1")

    def bash(self, pattern, tag):
        result = subprocess.run(["bash", "-c", '[[ "$1" =~ $PATTERN ]]', "bash", tag], env=dict(os.environ, PATTERN=pattern))
        return result.returncode == 0

    def test_lib_sh_matches_the_bounded_grammar(self):
        line = next(row for row in (SOURCE / "lib.sh").read_text().splitlines() if row.startswith("RC_TAG_RE="))
        pattern = line.split("=", 1)[1].strip("'")
        for tag in self.TAGS:
            with self.subTest(tag=tag):
                self.assertEqual(self.bash(pattern, tag), versions.RC_TAG_BOUNDED.fullmatch(tag) is not None)

    def test_the_staging_workflow_input_check_matches_the_ascii_grammar(self):
        workflow = (SOURCE.parents[2] / ".github/workflows/staging.yaml").read_text()
        line = next(row for row in workflow.splitlines() if "STAGING_TAG\" =~" in row)
        pattern = line.split("=~", 1)[1].split("]]", 1)[0].strip()
        for tag in self.TAGS:
            with self.subTest(tag=tag):
                self.assertEqual(self.bash(pattern, tag), versions.RC_TAG_ASCII.fullmatch(tag) is not None)


if __name__ == "__main__":
    unittest.main(verbosity=2)
