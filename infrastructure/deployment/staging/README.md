# Staging

The single QA environment: backend, PostgreSQL, guest PWA, Console, gateway, the extension zip, the Android app through Google Play internal testing and the iOS app through TestFlight. For QA and operators of the test host.

## Overview

- Each tag `vX.Y.Z-rc.N` updates the running application and keeps the database, media and all `.secrets` across release candidates. Only `down.sh` deletes data. There is no blue/green, no backup and no TTL.
- Staging builds nothing. It pulls the immutable artifacts of the tag's own commit and stops before touching the running environment if anything is missing, including a missing TestFlight or Google Play internal build.

```text
release/X.Y.Z --> CI Backend : evidence record + scanned backend image
              --> release CI : PWA/Console images (as prod: basePath /guest, /console), extension.zip (flat),
                               release-signed AAB -> Google Play internal, App Store IPA -> TestFlight
                               -> stayflow-release-frontend/<commit sha>/manifest.json
   tag vX.Y.Z-rc.N --> Actions > Staging (tag)
        find-evidence.py   CI Backend record -> backend image
        fetch-release.py   manifest -> PWA/Console images, download files, check sha256, flat zip
        deploy.sh up       render qa-notes/X.Y.Z.md -> pull 3 images -> docker save | ssh load -> up-env.sh
                             existing DB: Flyway validate (read-only) -> up (migrate) -> smoke -> index
                             empty DB:    up (migrate) -> catalog -> index
        pin.py publish     pin the backend image for the prod seal (backend/ci/pin.py)
QA opens the index (:14000), tests; the next rc keeps the data (or Actions > Staging down)
```

- Images must be `registry/...@sha256:<digest>`, every file must match its manifest sha256, and the manifest must carry the tag's `sha` and `tree`. The signed IPA and AAB are never downloadable; staging records only the IPA build number and the AAB version code (the CI run number).
- The manifest (`schema: 1`, written by release CI) holds `sha`, `tree`, `pwa_image`, `console_image`, `extension` (file, sha256), `ipa` (fingerprint, sha256, `build_number` `<N-1>.<run>`), `testflight`, `aab` (fingerprint, sha256, `version_code`) and `play_internal`. It is written only after both store deliveries succeeded; `testflight.build_number` must equal `ipa.build_number` and `play_internal.version_code` must equal `aab.version_code`. Build numbering is described in [frontend CI](../../../frontend/tooling/ci/README.md).
- `extension.zip` must be flat (`manifest.json` at the zip root); a nested folder stops `fetch-release.py`.
- The backend image comes from the CI Backend record (`find-evidence.py` runs the tag's own `backend/ci` code). A record older than 24 hours is refused: rerun CI Backend on the release branch, then Staging. Staging then pins `tag -> digest` (`backend/ci/pin.py publish`); Prod seal accepts only a head whose tree equals the last pinned rc ([prod seal](../production/README.md#cd-prod-seal-và-main)).

## Ports and URLs

```text
https://service-server.shrew-krait.ts.net:14000   index: rc, links, downloads, accounts
:14001   backend API (/api; used by the extension, Android app and IPA)
:14002   guest PWA: / -> 302 /guest; /api -> backend
:14003   Console: / -> 302 /console/login; /api -> backend
:14005   Console for Admin accounts (tailnet only): / -> 302 /console/login/admin
:12025   Mailpit (OTP mail)
:14004   LiveKit media, ICE over TCP only
```

- Ports are fixed because release CI bakes `https://service-server.shrew-krait.ts.net:14001` into the extension and the apps; changing the API port means rebuilding them.
- The web images are exactly the prod images. Each web port routes `/api` to the backend before Next.js, as prod nginx does, and the backend has the network alias `stayflow-backend-blue` so prod-built images work unchanged. One nginx gateway (`gateway.conf.template`) listens on 81, 82, 83 and 84 and publishes 14001, 14002, 14003 and 14005. Backend, PWA and Console publish nothing.
- Port 14005 mirrors prod's admin listener ([Admin over tailnet only](../production/README.md#admin-over-tailnet-only)): only this gateway sets `X-StayFlow-Edge`, the others strip it, so Admin accounts sign in only through 14005. The marker is `ADMIN_EDGE_SECRET` in `env/.secrets`, generated once and kept across rcs. Staging has one backend color; the port tests the gate, not blue/green.
- Backend URLs: `RESERVATION_GUEST_APP_URL` is `...:14002/guest` (guest QR) and `SUPPORT_CONSOLE_URL` is `...:14003/console`.
- Integrations are enabled as on prod: chatbot and PMS automation (prod OpenRouter key, staging-only `CHATBOT_ENCRYPTION_KEY`), DiFlow (own staging stack, see below), FCM (prod service account, Firebase project `stayflow-a43e7`, same package; staging AAB and IPA are built with `google-services.json` and `GoogleService-Info.plist` from the secrets `GOOGLE_SERVICES_JSON_BASE64` and `GOOGLE_SERVICES_PLIST_BASE64`), and guest web push (VAPID and encryption keys generated once per DB and kept in `env/.secrets`). Excluded on purpose: Apple PushToTalk (off, as prod) and MISA (sandbox only). Mail goes only to Mailpit and is never sent for real.
- LiveKit runs as `stayflow-stg-livekit` with keys generated once per DB. Devices connect to `wss://...:14001/livekit`; webhook and RoomService stay inside the Docker network. Media is ICE over TCP on fixed port 14004 (no UDP), published on `127.0.0.1:14004`, listed in `ports` as `14004/tcp` and opened by `tunnel.sh` with `tailscale serve --tcp=14004`. LiveKit advertises `STAYFLOW_STAGING_LIVEKIT_NODE_IP` (the tailnet IPv4 of the tunnel host); `up-env.sh` stops without it, and `off` runs signaling only. The host firewall must allow 14004/tcp. TCP over the tunnel is good enough to test call flows, not voice quality.
- Android: the same app `com.diid.stayflow`, release-signed, release name `STAGING <rc tag or branch> <short sha>`, versionCode = CI run number. Installing it overwrites the prod app (same key); QA installs it from Google Play internal testing, there is no APK to sideload.
- iOS: the same app through TestFlight internal testers, "What to Test" = `STAGING <rc tag or branch> <short sha> -> ...:14001`. It overwrites the prod app; return to prod by choosing the prod build in TestFlight or the App Store.
- Update notice: after an rc runs and the zip is on the index, `up-env.sh` tells the staging backend about the new builds (`PUT /api/configuration/app-updates/releases/{ANDROID|IOS|EXTENSION}`) using `APP_RELEASE_PUBLISH_TOKEN`, generated per deploy and kept only in `env/.env` and curl's stdin. A rejection turns the deploy red (`meta` = failed). `STAYFLOW_STAGING_PUBLIC_SCHEME=http` (loopback tests) skips it.

### Index page

- Shows the rc, status, commit, update time and workflow links; a three-step start for QA (Tailscale, sign in, OTP in Mailpit); app tiles (Console for Owner, Staff, Agency and Admin, guest PWA, Mailpit, API, and the Android and iOS store links); the extension zip with short install steps; and accounts per hotel, Agency and Admin with filter, search and copy buttons.
- QA test list: `qa-notes/X.Y.Z.md` of the tag's own commit (version without `-rc.N`), written per release in Vietnamese. `deploy.sh` renders it with `render-qa-notes.py` before uploading anything, `up-env.sh` publishes it as `public/qa.html` and the index links it under "Cần test trong bản này". No file for the version: no section, and the previous rc's list is removed. `down.sh` removes it too.
- `qa-notes` syntax, nothing else is interpreted and all text is escaped: `##`/`###` headings, `- item`, `1. item`, `- [ ] check item`, two more spaces per nesting level, `` `code` ``, `**bold**`, `[text](https://...)`.
- The accounts table is read from the DB after each `up` (`accounts.sql`), so it matches the tag's own seed; passwords come from the `-- Password for every account below:` line of the seed. `stayflow-demo-*` tenants are excluded.
- `index.html` and `public/downloads/*` are written per file (tmp then `mv`); the `public/` directory is never replaced because nginx bind-mounts it. If it was replaced from outside, `up-index.sh` recreates the index container.

## Getting started

On the test host (`viet.hq`), create the host configuration once:

```sh
S=/home/viet.hq/staging/stayflow-staging
install -m 600 .env.example $S/.env                              # then edit (incl. STAYFLOW_STAGING_LIVEKIT_NODE_IP)
install -m 600 backend.staging.env.example $S/backend.staging.env
$EDITOR $S/backend.staging.env
#   OPENROUTER_API_KEY            the prod key
#   CHATBOT_ENCRYPTION_KEY        staging only: openssl rand -base64 32 (never copy prod's)
#   DIFLOW_BASE_URL, DIFLOW_ACCESS_TOKEN, DIFLOW_BOTTLENECK_ALERT_TOKEN   from the staging DiFlow stack
#   FCM_CREDENTIALS_JSON          the prod credential on one line, in single quotes
#   NOTIFICATION_GUEST_WEB_PUSH_VAPID_SUBJECT   as prod: mailto:<email> or https://<host>
```

`up-env.sh` validates `backend.staging.env` before deleting or starting anything, lists every faulty key once and never prints a value. It stops on: a missing, empty or whitespace-only required key (read like Compose `env_file`; an unquoted `$` is rejected, wrap the value in single quotes); `FCM_CREDENTIALS_JSON` that is not a JSON object with `"type": "service_account"`; CR characters or malformed lines; any key staging sets or generates itself (all keys in the backend `environment` of `docker-compose.backend.yml`); a VAPID subject that is not `mailto:` or `https://`; a file readable by group or others; invalid Mailpit settings (`STAYFLOW_STAGING_MAIL_HOST`, `STAYFLOW_STAGING_MAIL_PORT`, `STAYFLOW_STAGING_MAIL_NETWORK`). It needs `python3` on the test host. Change the file path with `STAYFLOW_STAGING_BACKEND_ENV` in `$S/.env`.

Tunnel key in the test host's `~/.ssh/authorized_keys`:

```text
command="cat /home/viet.hq/staging/stayflow-staging/ports",restrict,port-forwarding,permitopen="127.0.0.1:*" ssh-ed25519 ... stayflow-staging-tunnel
```

On the service host (root, Tailscale with HTTPS certificates enabled):

```sh
install -m 755 tunnel.sh /opt/stayflow-staging/tunnel.sh
install -m 644 systemd/stayflow-staging-tunnel.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now stayflow-staging-tunnel
tailscale serve status        # https 12025, 14000-14003, 14005; tcp 14004 (tailnet only)
```

Every 30 seconds the tunnel adds or removes forwards and `tailscale serve` entries according to the `ports` file; the first time a port opens, Tailscale needs about a minute for the certificate.

Gitea repository settings: variables `STAGING_SSH_HOST`, `STAGING_SSH_PORT`, `STAGING_SSH_USER`, secrets `STAGING_SSH_KEY` and `STAGING_SSH_KNOWN_HOSTS` (verified ed25519 host key of the test host), and `REGISTRY_USER` / `REGISTRY_TOKEN` shared with CI Backend (package read and image pull).

## Commands

Run in `/home/viet.hq/staging/stayflow-staging/current`:

| Command | What it does |
| --- | --- |
| `./ls.sh` | Running rc and status |
| `./urls.sh` | The environment URLs |
| `./down.sh vX.Y.Z-rc.N` | Really delete DB, downloads and configuration, only if that tag is running |
| `./up-index.sh` | Regenerate the index; recreate the container if its mount is stale |
| `./clock.sh [DURATION]` | Set or restore the backend application clock (see below) |

`deploy.sh` calls `up-env.sh` and `up-mailpit.sh`; `fetch-release.py` and `find-evidence.py` run on the CI runner.

## Project structure

```text
/home/viet.hq/staging/stayflow-staging/      # all staging configuration; nothing is read from /etc/stayflow
├── .env                  # host configuration, mode 600 (template .env.example)
├── backend.staging.env   # filled by hand, mode 600 (template backend.staging.env.example); no rc touches it
├── .staging.lock         # shared lock: up, down, clock, index, mailpit
├── ports                 # 12025 14000 14001 14002 14003 14005 14004/tcp, read by the tunnel
├── current -> releases/run.*   # newest script bundle (manual commands); the 5 newest bundles are kept
├── public/               # nginx index: index.html, qa.html + downloads/*.zip
└── env/                  # state that survives rcs; only down.sh removes it
    ├── .secrets  .env  gateway.conf.template  meta  accounts.tsv
```

The repository side: `qa-notes/X.Y.Z.md` (QA test list per release), `render-qa-notes.py`, `deploy.sh`, `up-env.sh`, `up-index.sh`, `up-mailpit.sh`, `down.sh`, `clock.sh`, `ls.sh`, `urls.sh`, `lib.sh`, `tunnel.sh` with `systemd/`, `fetch-release.py`, `find-evidence.py`, Compose files `docker-compose.backend.yml`, `docker-compose.web.yml`, `mailpit.yml`, `index.yml`, `gateway.conf.template`, `accounts.sql` and `tests/`. `fetch-release.py`, `find-evidence.py` and `backend/ci/pin.py` import the shared CI code from `infrastructure/ci/lib`, so the workflow's `staging-ops` checkout lists `/infrastructure/ci/lib/`; `find-evidence.py` runs the tag's own `backend/ci` and, when the tag has one, its own `lib`. A leftover `envs/<slug>/` layout from an older version stops the deploy for the operator to inspect; only `down.sh` may delete it.

## Conventions

### Three machines

Only the dev machine and the service machine may SSH to the test machine, so the service machine is QA's entry point. The test machine cannot reach the registry: the runner pulls the digest, tags it `stayflow-stg-<backend|pwa|console>:sha256-<hex>`, then `docker save | ssh docker load` (an image already present is not sent again). Nothing binds `0.0.0.0`; `tunnel.sh` and `up-env.sh` refuse a wildcard bind.

```text
QA (tailnet) --https--> service: tailscale serve :1400N (tailnet only, *.ts.net cert)
                          | http 127.0.0.1:1400N, ssh -L (tunnel.sh reads the test host's `ports`)
                          v
                  test host: 127.0.0.1:{12025,14000-14005}  Docker
```

### DiFlow

Staging runs its own DiFlow (Compose project `stayflow-stg-diflow` in `/home/viet.hq/staging/diflow` on the test host, backend plus Postgres). It is host state, not in git and not managed by these scripts.

- It joins the external network `stayflow-stg_default`, so the backend uses `DIFLOW_BASE_URL=http://stayflow-stg-diflow-backend:8000`. `DIFLOW_BOTTLENECK_ALERT_TOKEN` in `backend.staging.env` must match the stack's `.env`.
- The stack lowers bottleneck detection thresholds so QA can reach them (`DIFLOW_BOTTLENECK_CURRENT_CASES=3`, `DIFLOW_BOTTLENECK_BASELINE_CASES=7`, `DIFLOW_BOTTLENECK_MIN_SAMPLES=3`); prod keeps the defaults.
- `down.sh` runs `down -v` and removes `stayflow-stg_default`; after staging is up again restart DiFlow so it joins the new network: `cd /home/viet.hq/staging/diflow && docker compose up -d --force-recreate`.

### Seed and Flyway

- Staging loads only the catalog `backend/src/main/resources/db/seeds/V*__seed_dev_test_data.sql` of the tag itself (accounts, hotels, rooms, prices, suppliers, items), and only when no Admin, Agency, Owner or hotel exists besides the Flyway-created demo tenant. It is one transaction (`psql -v ON_ERROR_STOP=1`); a failure rolls back and the next deploy retries. Operational data must be created through the API. Existing data is not edited when an rc updates.
- A migration freezes as soon as the rc containing it is on staging. The next change is a new migration; never edit an applied file or repair a checksum. The seed is not in the Flyway locations.
- For an existing DB, `up-env.sh` runs the candidate backend image in a one-shot container and calls `StagingFlywayPreflight` through Spring Boot `PropertiesLauncher`: Flyway `validate` only, no Spring start, no migrate or repair, read-only connection (`default_transaction_read_only=on`), statement timeout 30 seconds, Compose limit 90 seconds. It accepts new pending migrations and rejects an applied migration that was edited, missing or failed, or a DB newer than the candidate. A failure stops before `.env`, `.secrets`, gateway, meta, downloads or containers change.
- After validation the backend migrates at startup as in production. A migrate failure after the recreate keeps the state for investigation; there is no schema rollback or DB reset. A missing `.secrets` or generated key, or DB/media volumes without `.env`, makes the deploy refuse to generate replacements: restore the original state. Keep the DB volume, media volume and the host secrets (notably `CHATBOT_ENCRYPTION_KEY`); never rotate them between rcs.

### Clock offset

Run `clock.sh` from the `current` bundle on the test host:

```sh
./clock.sh -P7D       # backend time = now minus 7 days (not a fixed date)
./clock.sh -P6D       # advance one day between rounds of work
./clock.sh            # real time again; integrations return to normal
```

- The duration is ISO-8601, negative, at most `P31D` (for example `-P3DT2H`). The script takes the shared lock, runs the image's own clock guard before changing state, then recreates only the backend and waits for healthy within a bound. Production is rejected by the guard.
- The offset advances with real time during the backend's life. `restart` and a new rc keep the current offset; only `clock.sh` without arguments returns to real time. The offset is never passed through the host backend file. FCM/push, guest web push and DiFlow delivery are all off during an offset and return on restore; Mailpit and other integrations keep their configuration.
- Browser: the agent must set the Playwright clock to the same offset before acting, without changing the frontend; otherwise booking dates, past-date checks, expiries (voucher, subscription, session), task snoozes and timestamps can be wrong or blocked.
- Voice: do not use LiveKit during offset days; tokens use application time but the provider uses real time. Test voice only after returning to real time.
- Jobs keep running as in development replay (shift expiry, SLA and escalation, reservation activation, holds and no-show, guest data purge, subscription reminders, e-invoice drafts, voice reconcile, abandoned guest forms, SSE heartbeat) using the real tick and the application clock. Advancing a day processes due states on the next tick and does not replay skipped windows; missed reminders are accepted.
- Sign in again after every change: sessions and OTP expire by application time. Moving back in time with tokens or OTPs issued in the future may hit cooldowns or issued-at rejections; do not move back on history in use.
- The DiFlow outbox is always written; while delivery is off nothing is marked sent. After restore the dispatcher sends the backlog with the original `occurred_at`.
- Flyway ignores the application clock; SQL `now()` stays real PostgreSQL time. The owner accepted these limits.

### Public landing in Console

The sealed Console image also serves `/landing-page/` through the Console gateway port. Set the public `RECAPTCHA_SITE_KEY` in the host `.env` (`up-env.sh` passes it to Console at runtime), and its matching `RECAPTCHA_SECRET_KEY` and allowed hostname in `backend.staging.env` to test trial submissions. An empty or invalid public key rejects landing requests; Console login still works.

### When something fails

- Before Compose (manifest, sha256, nested zip, missing file, backend env file, image, arguments): the old environment is unchanged.
- After Compose: the environment is kept with `status=failed`. Read `docker logs stayflow-stg-<backend|pwa|console|gateway>`, fix, and rerun Staging with the same tag (the DB is kept).
- A failed Docker removal or a missing `.env` keeps the state and returns an error; do not delete by hand before `down.sh`.
- Smoke checks only: 14001 `/api/authentication/me` returns 401; 14002 `/` 302, `/guest` 200, `/api` 401; 14003 `/` 302, `/console/login` 200, `/api` 401. Business flows and Mailpit still need manual checks.

## Testing

```sh
python3 -B -m unittest discover -s infrastructure/deployment/staging/tests -v
```

CI Deployment runs this directory when `infrastructure/deployment/staging/**` or `staging.yaml` changes. `test_scripts.py` runs the real scripts against fake Docker, SSH and registry in a temp directory: it covers the flow and failure branches, DB and secret retention across rcs, seed only into an empty catalog, preflight failures leaving state unchanged, a complete bundle, and clock recreate and restore touching only the backend. It does not prove the real application or Docker work. `StagingFlywayPreflightTest` (PostgreSQL) and `DevelopmentClockGuardTest` cover the backend side. Until a real rc has run on the test host the change is not live-verified.

## Related

- [Deployment overview](../README.md), [production](../production/README.md), [development instances](../development/README.md)
- [CI guide](../../../.github/README.md#branch-flow)
