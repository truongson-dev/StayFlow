# Production

Runbook for the StayFlow production host (`room.diid.vn`): the backend runs blue/green behind a private nginx, while the database, LiveKit, PWA and Console run from a manual Compose file. For operators; the release flow that produces what runs here is in the [CI guide](../../../.github/README.md#branch-flow).

## Overview

- Public entry is `https://room.diid.vn`: Console at `/console`, guest PWA at `/guest`, Website at `/landing-page/` (served by the Console image), backend at `/api`, LiveKit signaling at `/livekit/rtc`. `/` redirects to `/landing-page/`; the temporary `operator.diid.vn` redirects to the main domain.
- The frontends call the API on their own origin, so a domain change needs no image rebuild. `RESERVATION_GUEST_APP_URL` is `https://room.diid.vn/guest`.
- Network `stayflow-prod-net` is `172.27.10.0/24` (gateway `.1`, nginx `.2`). The backend, frontends and DB publish no host ports. The public edge `prod-nginx` lives in `/opt/nginx` and also serves `flow.diid.vn`; a vhost change needs a reload, a Compose port or mount change recreates it (short ingress gap). Edge files are in [edge/](edge/) and [nginx/](nginx/); keep the host's existing DiFlow vhosts when syncing.

```text
room.diid.vn -> Cloudflare -> prod :443 -> prod-nginx
                                          |- /api          -> stayflow-nginx :8080 -> LIVE backend color
                                          |- /guest        -> PWA      172.27.10.30:3000
                                          |- /console, /landing-page -> Console 172.27.10.31:3000
                                          '- /livekit/rtc  -> LiveKit  172.27.10.40:7880
public :7881/TCP, :7882/UDP -> prod-nginx stream -> LiveKit (media)
backend blue / green -> stayflow-db 172.27.10.10:5432 (shared) + shared media volume
```

- DiFlow, LiveKit and Console reach the backend through `http://stayflow-api:8080` (alias of `stayflow-nginx`, always the LIVE color).
- Deployment is automated by CD from `main` once a [prod seal](#cd-prod-seal-và-main) exists: `CD Backend` runs `bg.sh`, `CD Web` runs `deploy-web.sh`. Both are enabled by repository variables (`DEPLOY_ENABLED`, `WEB_DEPLOY_ENABLED`).

## Host files

| Path | Role |
| --- | --- |
| `/srv/stayflow/release/deployment/production/` | Copy of `infrastructure/deployment/production/` without `tests/` and `seal.py`, refreshed by CD before each deploy |
| `/srv/stayflow/state/` | Host state, never in git and never overwritten by CD (details below) |
| `/srv/stayflow/release/deployment/production/docker-compose.manual.yml` | DB, LiveKit, PWA and Console (no backend, no Website service) |
| `/etc/stayflow/deployment.production.env` | Image digests for LiveKit and frontends, DB credentials, resource limits, `STAYFLOW_STATE_DIR` |
| `/etc/stayflow/backend.production.env` | Backend runtime: SMTP, signing keys, FCM, guest URL, `GUEST_*` and `EINVOICE_*` keys from [backend/.env.example](backend/.env.example), `APP_RELEASE_PUBLISH_TOKEN` |
| `/etc/stayflow/{pwa,console,mobile,extension}.production.env` | Per-app build configuration (see [frontend build](../../../frontend/tooling/build/README.md)) |
| `/srv/stayflow/state/livekit.yaml` | LiveKit keys, listen address, internal webhook; mode 600; template [livekit/config.example.yaml](livekit/config.example.yaml) |
| `/srv/stayflow/state/registry-auth/` | Docker credential for the Gitea registry; directory mode 700 |
| `/srv/stayflow/backups/` | Database dumps and web env backups |
| `/opt/nginx/` | Shared edge: `conf.d/room.diid.vn.conf`, `conf.d/admin.tailnet.conf`, `conf.d/operator.diid.vn.conf`, `stream.d/livekit.conf`, `nginx.conf`, `docker-compose.yml` (synced from `edge/` and `nginx/`) |
| `/opt/nginx/conf.d/00-monitoring-log-format.conf` | Owned by the host's monitoring, not in git; defines `log_format diid_metrics` that two vhosts use. Without it nginx will not start |

Env files are mode 600. Replacing a backend env value takes effect only after a new color is deployed (or the process recreated). Never print or commit values.

## Configuration

Names only; values live on the host.

- `backend.production.env` required keys: `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_ALLOWED_HOSTNAMES` (trial form fails closed with 503 without the secret), `SUPPORT_CONSOLE_URL`, `SUPPORT_ADMIN_CONSOLE_URL` (tailnet Console with base path; only Admin mail links to it), `SUPPORT_MAIL_LOGO_URL`, `AUTHENTICATION_MAIL_LOGO_URL`, `STAYFLOW_WEBSITE_URL`. A missing URL key stops the backend from starting, so a new color never becomes ready and `bg.sh` stops before switching visitors.
- DiFlow: `DIFLOW_ENABLED`, `DIFLOW_BASE_URL`, `DIFLOW_ACCESS_TOKEN`, `DIFLOW_BOTTLENECK_ALERT_TOKEN` (equals DiFlow's `STAYFLOW_BOTTLENECK_ALERT_TOKEN`). `diflow-backend` joins `stayflow-prod-net` from DiFlow's own Compose.
- LiveKit: `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` must match `keys` and `webhook.api_key` in `livekit.yaml`; rotate both files, then recreate LiveKit and the backend. `LIVEKIT_INTERNAL_URL=http://stayflow-livekit:7880` is for server API calls; `LIVEKIT_URL=wss://room.diid.vn/livekit` is returned to devices.
- Console runtime `RECAPTCHA_SITE_KEY` (not a build argument; changing it only recreates Console). PWA builds with `PWA_API_BASE_URL=http://stayflow-api:8080` and base path `/guest`; Console with `/console`. A changed base path or backend origin needs a new image.
- Apple review account: `AUTHENTICATION_OTP_ACCOUNT_EMAIL`, `AUTHENTICATION_OTP_ACCOUNT_TYPE` (`fixed` or `rand`) and `AUTHENTICATION_OTP_ACCOUNT_CODE`; values come from the product owner, never from the repository.
- SMTP uses implicit TLS on port 465 (SSL on, STARTTLS off).
- Blue/green state variables are in [backend/.env.example](backend/.env.example): `BACKEND_IMAGE_REPOSITORY`, `BACKEND_ENV_FILE`, DB settings, `ADMIN_EDGE_SECRET`, `ADMIN_NETWORK_ENFORCED`, `EDGE_CONTAINER`, `BG_TELEGRAM_*`, `BACKUP_KEEP`.

## Operations

### Backend blue/green

Two backend containers (`stayflow-backend-blue`, `stayflow-backend-green`) sit behind one long-lived `stayflow-nginx` and share one Postgres (`stayflow-db`) and one media volume. Scripts are in [backend/](backend/); run them from `/srv/stayflow/release/deployment/production/backend`.

```text
Cloudflare -> prod-nginx (edge)
   |- room.diid.vn /api   -> stayflow-nginx :8080 (public: always strips X-StayFlow-Edge) --.
   |- tailnet :9443 admin -> stayflow-nginx :8081 (trusted: sets X-StayFlow-Edge)           |-> LIVE color
   '- tailnet :9444 preview-> stayflow-nginx :8082 (preview) -------------------------------> IDLE color
```

| Script | Use |
| --- | --- |
| `./status.sh` | Read-only: live and idle color, where nginx really sends visitors, last watch, age of the spare |
| `./bg.sh <digest>` | Deploy `sha256:<64 hex>` (or `<BACKEND_IMAGE_REPOSITORY>@sha256:...`) to the idle color; tags are refused |
| `./switch.sh [--to blue\|green] [--yes]` | Move visitors to the other color (exit 3 if already live, 75 if the lock is busy) |
| `./errors.sh [--since "2 hours ago"] [-n 5]` | Request count through nginx and the first 5xx lines, with no query, header or body |
| `./retire.sh` / `./unretire.sh` | Stop the spare early; start it again and reset its one-week clock |
| `./reap.sh` | Stops a spare older than `STAYFLOW_IDLE_MAX_DAYS` (7); run daily by `stayflow-bg-reap.timer` |
| `./watch.sh` | One-hour post-switch watch; started by `bg.sh`, not by hand |
| `./bootstrap.sh [--adopt]` | One-time creation of the DB, nginx and first color on a host that has none |
| `./backup.sh`, `./notify.sh` | DB dump (run by `bg.sh`); Telegram report that never fails a deploy |

Install the reap timer once: copy `backend/systemd/stayflow-bg-reap.{service,timer}` to `/etc/systemd/system/`, `systemctl daemon-reload`, `systemctl enable --now stayflow-bg-reap.timer`.

Host state in `$STAYFLOW_STATE_DIR` (default `/srv/stayflow/state`):

| File | Role |
| --- | --- |
| `.env` | Shared settings (mode 600), template [backend/.env.example](backend/.env.example) |
| `.env.blue`, `.env.green` | Per color: `SLOT` and `IMAGE` (rewritten by `bg.sh`), template [backend/.env.slot.example](backend/.env.slot.example) |
| `nginx/upstream.conf` | Generated live/idle color, trusted edge IP and admin marker; never edit by hand |
| `watch.state`, `watch.log`, `history.log`, `idle.since`, `notify.log`, `backups/`, `.deploy.lock` | Watch, history, spare clock, reports, DB dumps, lock |

Deploy flow:

```text
lock -> live healthy? -> pull -> verified backup (pg_dump -Fc, sha256, pg_restore --list) -> replace IDLE color
  -> wait readiness -> smoke via preview :8082 -> switch (one transaction) -> watch 1 hour -> Telegram
```

- The live color is not touched before the switch. A failed backup, pull, readiness or smoke stops the deploy and visitors stay on the old version.
- Readiness is `/actuator/health/readiness` on management port 8081 (database included). Smoke uses `GET /api/configuration/app-updates/public/ANDROID:200` (the enum is upper case).
- Flyway of the new image migrates the shared DB at the replace step and a rollback does not undo the schema, so migrations must be additive (see [Database](#database)).
- After a successful switch `bg.sh` ignores HUP and PIPE and starts the watch before printing, so a dropped ssh cannot leave the new color unwatched. If the watch cannot start, `watch.state` becomes `ABORTED` and a report is sent. A deploy is refused while the previous watch still runs.
- `switch.sh` is a transaction (write state, `nginx -t`, reload, confirm the color, 5 probes). On failure, Ctrl+C or SIGTERM it restores and verifies the old state; if it cannot prove that, it fails loudly and keeps the old `.upstream.*` copy.
- Open SSE connections on the old color live up to 30 seconds after a reload, then reconnect; keep the old color running.

Automatic rollback (`watch.sh`, 10-second tick, started via `systemd-run` when available, else `setsid`):

| Condition | Result |
| --- | --- |
| Readiness of the live color fails 3 times in a row | Roll back immediately |
| From 50 requests since the switch, checked each 30 seconds, 2% or more answer 5xx (502, 503, 504 count; 4xx and health probes do not) | Roll back immediately |
| One hour without a violation | `PASSED`; the old color stays as the way back |
| Someone switches by hand | `CANCELLED` |

The rollback runs `switch.sh --auto --to <previous color>`; if someone already moved visitors there, `switch.sh` exits 3 and the watch records `CANCELLED`. Final states: `PASSED`, `CANCELLED`, `ROLLED_BACK`, `ROLLBACK_FAILED`, `ABORTED`. Only `STAYFLOW_WATCH_SECONDS` and `STAYFLOW_WATCH_TICK` can be tuned (rehearsal). A host reboot kills the watch: `status.sh` shows `RUNNING` with a dead PID, the next `bg.sh` marks it `ABORTED`, and no automatic rollback exists until then, so check `status.sh` and `errors.sh` after a reboot.

Rehearse on the test host with `STAYFLOW_BG_PREFIX=bgr`, a separate `STAYFLOW_STATE_DIR` and `BG_NOTIFY_DRY_RUN=1`; every Docker name carries the prefix. Before recreating or reloading `prod-nginx`, run `sudo edge/check.sh`: it builds the new edge config in a scratch directory and runs `nginx -t` in a throwaway container with the same image and mounts (exit 0 loads, 1 refused, 2 prerequisite missing).

### Admin over tailnet only

- Public `room.diid.vn` always removes `X-StayFlow-Edge`, even if a client sends it, and answers 404 for `/console/login/admin`, `/console/admin` and `/api/notification/admin/` ([nginx/room.diid.vn.conf](nginx/room.diid.vn.conf)). Admin pages and API exist only on the tailnet listeners of [nginx/admin.tailnet.conf](nginx/admin.tailnet.conf): `127.0.0.1:9443` (admin) and `127.0.0.1:9444` (idle-color preview), published to the tailnet by Tailscale serve. `stayflow-nginx:8081` accepts only the `EDGE_CONTAINER` address (default `prod-nginx`); `:8082` only the edge and loopback.
- The backend requires the marker (`ADMIN_EDGE_SECRET`, at least 32 characters, generated once by `bootstrap.sh`) for ADMIN accounts. Rotate by editing `.env` and deploying.
- Break-glass if the tailnet is lost: SSH to the host, set `ADMIN_NETWORK_ENFORCED=false` in `$STAYFLOW_STATE_DIR/.env`, deploy again, and set it back to `true` and deploy again when done.
- Prometheus metrics are served on management port 8081, routed by no nginx. Compose sets `STAYFLOW_COLOR=<SLOT>` so every series carries `color`.

### Manual Compose stack

For the database, LiveKit, PWA and Console (PWA and Console normally change through CD Web):

```sh
export DOCKER_CONFIG=/srv/stayflow/state/registry-auth
dc() { docker compose --env-file /etc/stayflow/deployment.production.env \
         -f /srv/stayflow/release/deployment/production/docker-compose.manual.yml "$@"; }
dc config --quiet
dc ps
dc pull && dc up -d --wait --wait-timeout 240
```

- Save the env and a DB backup before changing a digest. Roll back an image by restoring the old digest in the env and running `dc up -d --wait`; a schema is not rolled back this way. Keep the volumes `stayflow-prod-pgdata` and `stayflow-prod-media`.
- Manual DB backup without a password on the command line:

```sh
umask 077; mkdir -p /srv/stayflow/backups
docker exec stayflow-db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "/srv/stayflow/backups/stayflow-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

- After editing a vhost, `docker exec prod-nginx nginx -t && docker exec prod-nginx nginx -s reload`.
- LiveKit has no host port. It calls `http://stayflow-api:8080/api/communication/livekit/webhook`; nginx answers 404 for the public `/api/communication/livekit/` prefix and opens only `/livekit/rtc...` and `/livekit/settings`. Media uses `rtc.node_ip` of the host, `use_ice_lite=true`, TCP 7881 and UDP 7882 through the nginx stream. There is no TURN fallback, so a network blocking both ports cannot join. [livekit/verify-public.mjs](livekit/verify-public.mjs) checks join, audio, mute and reconnect with synthetic clients (`LIVEKIT_VERIFY_TRANSPORT=udp|tcp|auto`).

### Database

- Flyway keeps the production baseline `V0_0_0` and applies only missing incremental migrations; the application version never renames an applied migration. Never edit a checksum or history, run maintenance SQL or reset the DB to pass validation. The dev seed is never run on production.
- Blue/green requires expand-only migrations (rules in the [backend README](../../../backend/README.md#database-migrations)): the previous color keeps running against the migrated schema. A release that needs a destructive step is a separate, planned contract release.
- Before any schema change, confirm a restorable backup (`pg_restore --list`) and rehearse the migration on an isolated copy. Migrations use `lock_timeout = 5s` and `statement_timeout = 15min`; a held lock fails and rolls back the whole migration.
- If a destructive migration was committed, rollback means restoring the pre-upgrade dump together with the matching image and config, accounting for writes since the backup. Changing the image alone cannot restore dropped structures.
- A new DiFlow-facing event type needs the matching DiFlow release deployed first; back up both databases before either upgrade.

## Giám sát (Grafana)

Dashboard **StayFlow · Production** (uid `stayflow-production`, folder PRODUCT) lives on the central Grafana on the monitoring host (srv). Sources are in `monitoring/`. Everything only reads prod and never touches `stayflow-backend-*` or `prod-nginx`; for the database it uses only the read-only role `stayflow_monitor` (`pg_monitor`).

```text
prod                                               srv (Prometheus, Grafana, blackbox)
  room.diid.vn.access.log -+
  stayflow-nginx (stdout) ---+-> stayflow-traffic-exporter.py --+
  gdrive-sync.json (backup)-> stayflow-ops-exporter.py -------+-> /var/lib/observe-host/metrics/*.prom
  docker + state/nginx/upstream.conf                           -> node-exporter -> tunnel -> job prod-node
                                                     probe room.diid.vn ---------> job stayflow-room-http
  stayflow-backend-{blue,green}:8081/actuator/prometheus (private stayflow-prod-net)
  stayflow-backend-metrics (relay, 127.0.0.1:18081) -- observe-central-to-stayflow.service --> job stayflow-backend
  stayflow-postgres-exporter (127.0.0.1:18187) -> stayflow-db (role stayflow_monitor) ----------> job stayflow-postgres
```

| Component | Files | Runs where |
| --- | --- | --- |
| Request counts, latency per route and color | `monitoring/stayflow-traffic-exporter.py`, `monitoring/prod/compose-stayflow-traffic-metrics.yml` | container `stayflow-traffic-metrics` in `/opt/monitoring-exporters/docker-compose.yml` |
| Live color, version, backup age | `monitoring/stayflow-ops-exporter.py`, `monitoring/systemd/stayflow-ops-metrics.{service,timer}` | systemd timer, 30 seconds, on prod |
| Backend metrics relay (both colors, private 8081) | `monitoring/stayflow-backend-metrics-relay.py`, `monitoring/prod/compose-stayflow-backend-metrics-relay.yml` | container `stayflow-backend-metrics`, network `stayflow-prod-net` |
| PostgreSQL metrics | `monitoring/prod/compose-stayflow-postgres-exporter.yml`, `monitoring/prod/postgres-exporter/queries.yaml` (+ `queries-statements.yaml`) | container `stayflow-postgres-exporter` (pinned `prometheuscommunity/postgres-exporter:v0.17.1`) |
| Tunnel from srv to the two collectors | `monitoring/srv/observe-central-to-stayflow.service`, `monitoring/central/prometheus-stayflow-backend-jobs.json` | `/etc/systemd/system/` and `prometheus.yml` on srv |
| Public probe | `monitoring/central/prometheus-stayflow-job.json`, `monitoring/central/blackbox-stayflow.yml` | `prometheus.yml`, `blackbox.yml` on srv |
| Dashboard, alerts | `monitoring/grafana/stayflow-production.json`, `monitoring/grafana/stayflow-alert-rules.json` | imported through the Grafana API |
| Telegram contact point | `monitoring/grafana/telegram-contact-point.yml` | `provisioning/alerting/` on srv; policy through the API |

Host constants are not in git. `stayflow-alert-rules.json` uses `@GRAFANA_URL@` and `@PROD_SERVER_IP@`, and `telegram-contact-point.yml` uses `@TELEGRAM_CHAT_ID@`; replace them at import. The real values are on srv under `/opt/stacks/infrastructure/monitoring/central/`: Grafana URL and prod IP are `dashboard_url` and `server_ip` of the `ProdHost*` rules in `rules.json`; the chat id is `chatid` in the running `provisioning/alerting/telegram.yml`. The bot token is in `secrets/telegram_ops_bot_token`, mounted into Grafana and never on a command line.

Install (additive only; keep a `.bak-<date>-mon` copy of every file you edit):

1. Prod, `/opt/monitoring-exporters/`: copy `stayflow-traffic-exporter.py` and `stayflow-ops-exporter.py`; add the service from `monitoring/prod/compose-stayflow-traffic-metrics.yml` to `docker-compose.yml` and run only `docker compose up -d stayflow-traffic-metrics`; add `stayflow-nginx` to the `containers` array of `alloy/update-backend-log-links.sh`; copy the two systemd units, `systemctl daemon-reload`, `systemctl enable --now stayflow-ops-metrics.timer`.
2. srv: add `monitoring/central/blackbox-stayflow.yml` to `blackbox.yml` and the job `monitoring/central/prometheus-stayflow-job.json` to `scrape_configs` (reload with SIGHUP).
3. srv, Grafana API: import the dashboard (`POST /api/dashboards/db`, `overwrite`), the rule group (`PUT /api/v1/provisioning/folder/central-product/rule-groups/stayflow`, after replacing placeholders), the contact point and the policy (`product=stayflow` goes to email with `continue`, then Telegram).
4. Prod, read-only DB role, once (the password lives only in a file owned by 65534, mode 0600, never in git, argv or logs; `printf` is a shell builtin so it is not in the process list):

   ```bash
   cd /opt/monitoring-exporters && mkdir -p secrets postgres-exporter
   [ -s secrets/pg-monitor-password ] || (umask 077; head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > secrets/pg-monitor-password)
   chown 65534 secrets/pg-monitor-password && chmod 600 secrets/pg-monitor-password
   { printf "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'stayflow_monitor') THEN CREATE ROLE stayflow_monitor LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 5 PASSWORD '%s'; END IF; END \$\$;\n" "$(cat secrets/pg-monitor-password)"
     echo "GRANT pg_monitor TO stayflow_monitor;"; } \
     | docker exec -i stayflow-db sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
   ```

5. Prod: copy `stayflow-backend-metrics-relay.py` and `postgres-exporter/queries.yaml`; add the services from `compose-stayflow-backend-metrics-relay.yml` and `compose-stayflow-postgres-exporter.yml` (with the `stayflow-prod-net` external network block) and run only `docker compose up -d stayflow-backend-metrics stayflow-postgres-exporter`.
6. Prod, `/root/.ssh/authorized_keys`: the srv key line needs `permitopen="127.0.0.1:18081"` and `permitopen="127.0.0.1:18187"` in addition to the existing monitoring ports.
7. srv: copy `monitoring/srv/observe-central-to-stayflow.service` to `/etc/systemd/system/` (replace `@PROD_SSH_HOST@`), `systemctl enable --now observe-central-to-stayflow.service`, and add the two jobs of `monitoring/central/prometheus-stayflow-backend-jobs.json` to `scrape_configs`. The unit is separate so restarting it does not drop other products' data.

The relay resolves `stayflow-backend-blue` and `stayflow-backend-green` through Docker DNS and labels series with the `color` of the container that answered, so the scrape survives blue/green without config changes. A color that never deployed or is stopped has no series; a container that does not answer 200 sets `stayflow_backend_scrape_up{color}` to 0.

### Enable `pg_stat_statements` (panel "SQL chậm nhất")

Loading `pg_stat_statements` needs one restart of `stayflow-db`, done in the approved cutover window (the application reconnects within seconds). Every step is idempotent.

```bash
PSQL='exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
cur=$(docker exec stayflow-db sh -c "$PSQL -Atc \"show shared_preload_libraries\"")
case ",$cur," in
  *,pg_stat_statements,*) echo "already loaded: no restart needed" ;;
  *) new="${cur:+$cur,}pg_stat_statements"              # keep the libraries already loaded
     echo "ALTER SYSTEM SET shared_preload_libraries = '$new';" | docker exec -i stayflow-db sh -c "$PSQL"
     docker restart stayflow-db ;;                          # once, inside the approved window
esac
until docker exec stayflow-db pg_isready -q; do sleep 1; done
echo "CREATE EXTENSION IF NOT EXISTS pg_stat_statements;" | docker exec -i stayflow-db sh -c "$PSQL"
cd /opt/monitoring-exporters
grep -q stayflow_pg_statement postgres-exporter/queries.yaml || {
  cp -a postgres-exporter/queries.yaml postgres-exporter/queries.yaml.bak-$(date +%Y%m%d)-mon
  cat /path/to/monitoring/prod/postgres-exporter/queries-statements.yaml >> postgres-exporter/queries.yaml; }
docker compose restart stayflow-postgres-exporter           # the exporter only
curl -s 127.0.0.1:18187/metrics | grep -c '^stayflow_pg_statement'   # > 0 means done
```

Do not add the `stayflow_pg_statement` queries before the extension exists: they fail on every scrape. SQL text is normalized (constants become `$1`).

### Reading the dashboard

- Two sources, no double counting: the backend's Micrometer metrics (`job="stayflow-backend"`) feed everything about the API (traffic per app, top hotels, p50/p95/p99, slowest API by Spring route pattern, exception types, Blue/Green row, JVM, Hikari, SSE, LiveKit, business row). nginx logs only cover what Micrometer cannot: Requests per minute, 5xx 1h and p95 in the overview (they include the guest page, the console and errors nginx answers itself), plus the 5xx and p95 alerts. Panels without data say "Chưa có dữ liệu", not zero.
- SSE requests (path ending `/stream`) are excluded from latency; requests over 30 seconds are counted apart (`*_long_requests_total`). Percentiles interpolate within 8 buckets from 50 ms to 10 s, so they are estimates.
- Variables: **Khách sạn** filters only the top-hotels panel, **App** filters by the `X-StayFlow-Client` header (extension, mobile, pwa, console, `other`), **Màu** by `blue` or `green`.
- API paths are normalized: any segment with digits, or a long token, becomes `:id`; guest codes become `:code`. A route is learned only from responses that prove it exists (2xx, 3xx, 400, 409, 422); other paths collapse into `(unmatched)`, with at most 300 routes and the remainder in `(other)`.
- Each collector has a heartbeat (`stayflow_traffic_exporter_last_success_timestamp_seconds`, `stayflow_ops_exporter_...`). Panels show only while it is younger than 120 seconds; the "Dữ liệu cũ?" tile shows the age. Backup age comes from `gdrive-sync.json` (only finished `run` entries with status `success`). `stayflow_spare_clock_start_timestamp_seconds` is `idle.since`, the spare color's one-week clock.
- Version is the first 12 characters of the image digest, as in `status.sh`.
- Alerts (group `stayflow`, `product=stayflow`, email then Telegram): edge and host health, backup age, stale collectors, `StayFlowHigh5xx` (branches `edge` and `api`, each 50 requests and 2% 5xx over 1 hour), `StayFlowEdgeLogMissing`, and four backend rules `StayFlowJvmHeapHigh`, `StayFlowHikariPending`, `StayFlowDeliveryFailures`, `StayFlowClientErrorSpike` (thresholds are in `stayflow-alert-rules.json`; their `noDataState` is OK because `StayFlowSiteDown` covers a dead backend). RAM and disk alerts already exist as `ProdHostLowMemory` and `ProdHostDiskAlmostFull`.
- The stale `monitoring-tunnel.service` on prod is not used by StayFlow; srv connects to prod with `observe-central-to-product.service` and `observe-central-to-stayflow.service`.

### Logs: nginx source and backend errors

- `stayflow-nginx` writes JSON to stdout; Docker keeps it in `/var/lib/docker/containers/<id>/<id>-json.log` (rotated 50 MB x 5). `backend-log-links.timer` (every 15 seconds) runs `alloy/update-backend-log-links.sh`, which makes a HARD LINK (not a symlink) to `/opt/monitoring-exporters/alloy/backend-logs/stayflow-nginx.json.log` and recreates it when the container or log file changes. The exporter container mounts the `backend-logs` directory read-only, so a re-created link stays visible; after a rotation it finishes the old file and reads the new inode from byte 0.
- The same script links `stayflow-backend-blue.json.log` and `stayflow-backend-green.json.log`; Alloy reads `stayflow-backend-*.json.log` and joins each stack trace into one event. The color is in the `filename` label, so the **Màu** variable filters by filename.
- The **Lỗi chi tiết** row shows ERROR events with stack traces (maximum 200 events), the top 15 exception and logger groups, and WARN versus ERROR per 5 minutes. Clicking a group, the exception name in "Lỗi theo loại", "Lỗi 5xx 1h" or "5xx % theo màu" opens the log panel prefiltered for that time range. Loki on srv caps `max_entries_limit_per_query: 1000` and `max_query_length: 168h` in `loki/loki.yml` (host config, not in git).
- Logs can contain personal data; viewing rights follow the dashboard and no viewer is added. App and extension errors keep only the error type by design.
- Test: `python3 -B -m unittest infrastructure/deployment/production/tests/test_monitoring.py` (no Docker or network).

### Switching color from Grafana

The **Chuyển màu tay (Admin)** panel has **Kiểm tra** (runs every check, changes nothing) and **Chuyển khách** (asks, then switches). It runs exactly `backend/switch.sh --yes --to <color>` on prod, with the same transaction and conditions; there is no second implementation.

```text
Grafana (browser) --POST /bluegreen/switch {"to":"green"}--> nginx srv :13300 --> gateway.py (127.0.0.1:18769)
   cookie + Origin + X-Observe-Action                          stayflow_bluegreen.py: asks Grafana who this is and whether Admin,
                                                               rate limits, one request at a time, writes bluegreen-audit.jsonl,
                                                               then ssh (key on srv, tailnet) to prod
prod authorized_keys: restrict,from="<srv>",command="stayflow-bluegreen-gate.sh"  (runs only this script)
```

Only an org Admin (or server admin) is accepted, checked on the server; hiding the button is cosmetic. The gate `monitoring/prod/stayflow-bluegreen-gate.sh` refuses with a reason and touches nothing: `not_enabled` (no blue/green state), `deploy_running` (lock held), `watch_running`, `nginx_inconsistent`, `already_live`, `target_unhealthy`, `busy` and `cooldown` (60 seconds between switches). Every switch attempt calls `backend/notify.sh` and is recorded in `history.log` and `gate-actions.jsonl`; the last 50 events feed the "Kết quả chuyển màu của bạn" table. Limits: 12 checks and 3 switches per minute per person; after 150 seconds `switch.sh` is stopped and its own rollback is the source of truth.

Install: copy `monitoring/prod/stayflow-bluegreen-gate.sh` to `/opt/monitoring-exporters/` (root, 0755; outside the release directory so CD keeps it); on srv copy `monitoring/central/stayflow_bluegreen.py`, create `bluegreen.json` from `bluegreen.json.example` (0600), generate a dedicated ed25519 key and prod's host key file on srv, add the one restricted `authorized_keys` line on prod, hook `stayflow_bluegreen` into `gateway.py` and a `location /bluegreen/` (`proxy_read_timeout 175s`) into the monitoring nginx, restart only `observe-central-gateway.service`, set the two Loki limits above and re-import the dashboard. Test: `python3 -B -m unittest infrastructure/deployment/production/tests/test_bluegreen_button.py`.

## CD: Prod seal và main

`main` only delivers and builds nothing. Every prod artifact is fixed once on the release branch by the **Prod seal** workflow and recorded in a write-once seal keyed by git tree. Merging the release into `main` keeps the tree, so CD on `main` finds the seal.

```text
release/vX.Y.Z head -- tree == tree of the last staged rc? -- no --> stop (stage a new rc)
        | yes
        |- backend image  = staging pin of that rc                  (reused, not built)
        |- pwa/console    = stayflow-release-frontend/<rc sha>/manifest.json
        |- extension zip, Play-signed AAB+APK, App Store IPA         (built once -> write-once ledger)
        v
stayflow-prod-seal/<tree>/seal.json  +  annotated tag vX.Y.Z-prod.N (on the release head)
        | merge release -> main (same tree)
        v
CD Backend      seal.images.backend      -> bg.sh                 (DEPLOY_ENABLED)
CD Web          seal.images.pwa/console  -> deploy-web.sh         (WEB_DEPLOY_ENABLED)
CD Distribution seal.apps -> Chrome Web Store / Play / TestFlight (DISTRIBUTION_<APP>_ENABLED)
                          -> Gitea release vX.Y.Z + SHA256SUMS    (DISTRIBUTION_RELEASE_ENABLED)
no seal for main's tree -> "Chưa có prod seal cho tree này", every CD job stops
```

Steps:

0. Release prep: write the App Store notes for this version in `infrastructure/deployment/distribution/release-notes/X.Y.Z.txt` (Vietnamese, 1 to 4000 characters). It is the only source of "What's New", is part of the iOS fingerprint and therefore of the manifest and seal.
1. QA accepts the last `vX.Y.Z-rc.N` (already run on Staging). The head of `release/vX.Y.Z` must have exactly that rc's tree; a content change after the rc needs a new rc and staging.
2. Run **Prod seal** (Actions, Prod seal, Run workflow, `release/vX.Y.Z`). A rerun on a sealed tree builds nothing; a ledger entry for the version-build is restored, not rebuilt.
3. Check the run summary: image digests, per-file sha256, warnings. An IPA failure is only a warning (`ios: null`); the seal is write-once per tree, so an IPA for that version needs a fixed runner and a new rc.
4. Merge the release into `main`. CD runs from the seal; each deploy runs only if its variable is `true`. iOS continues to App Store review and the **CD iOS Update Notice** workflow (every 30 minutes) announces the update when Apple releases it; see [distribution](../distribution/README.md#ios-app-store-review-and-update-notice).

`seal.json` (schema 1) holds: `repository`, `version`, `tree`, `release_branch`, `release_sha`, `rc_tag`, `rc_sha`, `prod_tag`, `images` (`backend`, `pwa`, `console` digests), `apps` (`extension`, `android`, `ios`, each with `key`, `version`, `build`, `ledger`, `manifest_sha256` and `files` sha256), `warnings`, run URLs, `frontend_manifest` and `sealed_at`.

| When | Condition | Result |
| --- | --- | --- |
| Prod seal | Missing or empty `release-notes/X.Y.Z.txt` (or over 4000 characters); ref is not `release/vX.Y.Z`; tree differs from the last rc; rc for another version; rc not staged; rc frontend manifest missing; image gone from the registry | Stops before building |
| Prod seal | Ledger downgrade; runtime changed without a version or build bump; native build did not increase (Android build is the Prod seal run number); first run without `DISTRIBUTION_<APP>_INITIAL_VERSION` | Stops before building that app |
| Prod seal | Extension or Android build fails | No seal, no tag |
| Prod seal | A different seal already exists for the tree; tag `vX.Y.Z-prod.N` is on another commit | Stops, keeps the first seal |
| main | No seal for the tree; wrong schema, repository or tree; image gone from the registry | Every CD job stops |
| main | Manifest or ledger file sha256 differs from the seal; identity differs from current configuration | No upload, no rebuild |

The Website is sealed inside the Console digest; it has no image or deploy of its own.

`seal.py` and the distribution `run.py` share the sealed-entry contract, the release note and the Gitea Packages client through [`infrastructure/ci/lib`](../../ci/README.md) (`lib.ledger`, `lib.release_notes`, `lib.gitea`, `lib.pin`); neither folder imports the other, and every workflow job that runs them checks out `/infrastructure/ci/lib/`.

`deploy-web.sh` (run on prod over ssh by CD Web) changes only `PWA_IMAGE` and `CONSOLE_IMAGE`: it checks immutable digests, pulls both before touching a container, backs the env up to `/srv/stayflow/backups/web-<UTC>`, writes the new env with mode 600, runs `dc config --quiet`, then `dc up -d --no-deps --pull never --wait pwa console`. Unhealthy containers restore the old env and are recreated; unchanged digests do nothing. Before enabling `WEB_DEPLOY_ENABLED=true`, confirm on prod that `PROD_SSH_USER` can write `/etc/stayflow/deployment.production.env` and `/srv/stayflow/backups`, run docker, and pull with `DOCKER_CONFIG=/srv/stayflow/state/registry-auth`. CD Backend calls `production/backend/bg.sh <digest>`.

Gitea configuration (names only):

| Name | Kind | Used by |
| --- | --- | --- |
| `GITEA_RELEASE_TOKEN` (from secret `DISTRIBUTION_GITEA_TOKEN`, repo write) | env | Prod seal tag `vX.Y.Z-prod.N`; CD Distribution tag `vX.Y.Z` and Gitea release |
| `REGISTRY_USER`, `REGISTRY_TOKEN` | variable, secret | Read and write the seal, read pin and manifest, check images |
| `DISTRIBUTION_GITEA_TOKEN`, `DISTRIBUTION_<APP>_BUILD_ENV_JSON`, `DISTRIBUTION_API_ORIGIN`, `DISTRIBUTION_<APP>_CONFIG_REVISION`, `DISTRIBUTION_<APP>_INITIAL_VERSION` | secret, variable | Prod seal builds and identity check on main |
| `APP_RELEASE_PUBLISH_TOKEN` (same value as in `backend.production.env`) | secret | CD Distribution tells the backend a build reached a store (in-app update notice) |
| `ANDROID_SIGNING_SHA256`, `PLAY_TRACK`, `IOS_CERTIFICATE_BASE64`, `IOS_CERTIFICATE_PASSWORD`, `IOS_PROFILE_BASE64`, `IOS_TEAM_ID` | variable, secret | Signing in Prod seal (`PLAY_TRACK` is in the fingerprint) |
| `PROD_SEAL_IOS_ENABLED` | variable, optional | `false` skips the IPA build and records a warning |
| `DEPLOY_ENABLED`, `WEB_DEPLOY_ENABLED`, `DISTRIBUTION_RELEASE_ENABLED` | variable, default off | Per-lane delivery switches on main |
| `PROD_SSH_USER`, `PROD_SSH_HOST`, `PROD_SSH_KEY`, `PROD_SSH_KNOWN_HOSTS` | variable, secret | CD Backend, CD Web, [Ops Backend](../../../.github/workflows/ops-backend.yaml) |

Verify with `python3 -B -m unittest discover -s infrastructure/deployment/production/tests -v`.

## Related

- [Deployment overview](../README.md)
- [Distribution](../distribution/README.md) and [staging](../staging/README.md)
- [CI guide](../../../.github/README.md)
- [Backend conventions](../../../backend/README.md#conventions)
