# Development instances

Isolated full-stack instances of StayFlow on the development server, one per Unix user and feature name. `docker-compose.yml` in this folder is a template; `compose.sh` resolves it into a private Compose snapshot with its own images, network, data volumes, secrets and ports, and never modifies the shared env files. For developers and coding agents working in a git worktree.

## Overview

```text
worktree --compose.sh--> private snapshot --> project stayflow-dev-u<uid>-<instance>
                                              db, backend, seed (one-shot), nginx, waker, LiveKit, Mailpit, PWA, Console
```

- Without `--instance`, a stable name derives from the worktree path. An explicit name is 1 to 40 lowercase letters, digits or hyphens. Different Unix users can both use `checkin`; the project name includes the UID.
- Another worktree cannot reuse an instance name under the same Unix user. A command for an instance that is not running lists the instances on the machine; pick one with `--instance NAME` or `STAYFLOW_DEV_INSTANCE=NAME`.
- New databases run the immutable `V0_0_0` baseline plus every incremental migration, then the one-shot `seed` service loads the hotel catalog (accounts, hotels, READY rooms, prices, suppliers, items) and no operational rows. `seed` normally shows Exited (0); its database marker keeps edits and deleted rows across `up`, and `destroy --yes` removes it. Use `logs seed` if ingress is blocked by a seed failure.
- Backend, PWA, Console and LiveKit sleep after 30 minutes without traffic (an open SSE or WebSocket stream counts as traffic); the database, Mailpit, nginx and the `waker` sidecar keep running. The next request to the API, Guest, Console or LiveKit URL, or to the backend's localhost port, is held until the instance is healthy (usually under a minute) and then answered with a `307` to the same URI; after 150 seconds it gets a plain-text `503` pointing to `logs backend`. A browser, `curl` and `fetch` follow the redirect; a client that does not (CORS preflight, WebSocket handshake) should retry. `docker compose ps` shows sleeping services as Exited, and `stop`/`start` work as usual.
- App version changes never rename applied migrations; investigate unexpected history instead of repairing checksums.

## Getting started

From your worktree:

```sh
./infrastructure/deployment/development/compose.sh --instance checkin up --build --wait
./infrastructure/deployment/development/compose.sh --instance checkin urls
./infrastructure/deployment/development/compose.sh --instance checkin down
```

First startup builds the app images from this worktree (`up --build` is explicit); a later `up --no-build` reuses them. A build never overwrites another instance's image tag. For host frontend development:

```sh
./infrastructure/deployment/development/compose.sh --instance checkin frontend mobile   # or extension, pwa
```

This injects the instance API and a dedicated dev-server port. Next and Vite use the localhost backend port; Mobile and Extension use the instance's public HTTPS API. WXT advertises its localhost port, so forward it over SSH when Chrome runs elsewhere. Ordinary `pnpm dev:*` keeps the shared central dev settings. `pnpm build:dev` in `frontend/` builds all apps with this instance's endpoints (`STAYFLOW_DEV_INSTANCE=NAME pnpm build:dev` for a named one); see [frontend build](../../../frontend/tooling/build/README.md#development).

## Commands

| Command | Result |
| --- | --- |
| `up [--build] [--wait] [SERVICE...]` | Start this instance in the background |
| `build`, `rebuild`, `recreate [SERVICE...]` | Build; build and start; apply env or config changes with existing images |
| `down` | Remove containers and network; keep data and port assignment |
| `stop`, `start`, `restart` | Normal Compose operations (`restart` does not reload env; use `recreate`) |
| `status`, `ps`, `logs`, `exec`, `run` | Inspect or use this instance |
| `config --quiet` | Validate configuration without printing secrets (plain `config` may expose credentials) |
| `list [--json]` | Managed instances, owners, worktrees, state and URLs |
| `urls` | API, Guest, Console, Website, LiveKit and Mailpit URLs |
| `frontend APP [ARGS...]` | Host frontend dev server for this instance |
| `frontend-env APP` | App endpoint projection only, no Docker access |
| `replay`, `replay --prime` | Play two weeks of hotel operations through the API; add fresh holds and requests after a restore |
| `snapshot save\|restore TAKE`, `snapshot list` | Save or restore the database, task media and replay state |
| `test [COMMAND ARGS...]` | Run the frontend headless suite, or a custom command from the repository root, with this instance's context |
| `destroy --yes` | Delete this instance's containers, volumes, network, image tags, snapshots and host dev processes |
| `destroy --all --yes` | Delete managed instances of the current Unix UID only |

Other Compose commands are forwarded to the snapshot (put the command first). The Unix account defines ownership, so people sharing one login share `destroy --all`; use unique names or separate accounts. Docker access is not a security boundary between users.

## Configuration

- Shared inputs are `/etc/stayflow/{deployment,backend,pwa,console}.development.env`; set `STAYFLOW_DEVELOPMENT_ENV_DIR` to another readable absolute directory if needed. Each Unix user needs accessible dev configuration and TLS files.
- The single worktree-local private file is `.env.dev`, described by the root `.env.example`, which is the field allowlist. The helper applies its fields to the backend after the shared base, then enforces instance credentials, provider opt-ins and the clock guard. Unknown or duplicate fields are refused without printing them. Use one `KEY=value` per line, literal values, comments on their own line.
- Ports: each instance gets 15 ports from blocks in 21000 to 29999 (DB, backend, Mailpit, API, Guest, Console, Website, LiveKit signaling and media, WXT, Metro, three web dev servers), allocated under a host-wide lock and checked for TCP and UDP. They persist across `down` in an `<project>-allocation` volume; a saved port taken by an outside process makes `up` fail instead of changing the URL. No outside process is stopped.
- `STAYFLOW_DEV_IDLE_MINUTES=N` sets the idle time when the waker is created: `up`, `rebuild` or `recreate waker` (a whole number, `0` never sleeps but waking still works); the default is 30. The `waker` only starts and stops the four services of its own instance (matched by `io.stayflow.dev.*` labels) and mounts the Docker socket read-write for that.
- DB, auth and LiveKit credentials and guest identity encryption and hash keys are generated per instance and kept across down and up.
- Outbound providers are off in isolated instances. Opt in per `up` or `recreate`: `STAYFLOW_DEV_FCM=1` (push), `STAYFLOW_DEV_DIFLOW=1` (DiFlow), `STAYFLOW_DEV_APNS=1` (Apple PushToTalk, physical-device tests only), or `STAYFLOW_DEV_EXTERNAL_PROVIDERS=1` (all of them).
- Guest Web Push is off by default. An authorized instance may store a `guest_web_push` object in its private `instance.json` (mode 0600) with `enabled`, `public_key`, `private_key`, `encryption_key` and `subject`; all four strings are required when enabled. Never print the private state or the resolved Compose environment.
- Private records and resolved configuration live in `${XDG_STATE_HOME:-$HOME/.local/state}/stayflow/development/<project>/` (700/600); `STAYFLOW_DEV_STATE_DIR` overrides it. Docker resources carry `io.stayflow.dev.*` labels.

### Development clock offset

To create history at an earlier application time, recreate only the backend behind wall time:

```sh
STAYFLOW_DEV_CLOCK_OFFSET=-P3DT2H ./infrastructure/deployment/development/compose.sh recreate backend   # app time = now - 3d 2h
./infrastructure/deployment/development/compose.sh recreate backend                                  # back to wall time
```

- The offset is an ISO-8601 duration, negative, at most `P31D`, read once at startup. `restart` and `start` keep it; any `up` returns to wall time.
- The helper refuses the variable on every other command and together with the push or DiFlow opt-ins or enabled Web Push. The backend refuses an offset unless `STAYFLOW_DEPLOYMENT_ENVIRONMENT` is `development` or `staging`; production rejects it.
- Sign in again after a change: tokens are issued in application time. Staging has its own [clock script](../staging/README.md#clock-offset).

### Worktree-local AI provider

- Create `.env.dev` from the root `.env.example` with mode 0600 (`install -m 600 .env.example .env.dev` only if it does not exist). Never print, commit, source or share it between worktrees. The loader refuses symlinks, hard links, non-regular files, other-owner files and any mode other than 0600.
- The AI section holds `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, the chatbot feature, model, encryption and quota fields, and the PMS feature and model fields. All are backend-only; one OpenRouter key serves chatbot, PMS descriptions and Jev.
- Each feature is enabled independently with `true` or `false`. An enabled feature without a key fails; the chatbot also needs a stable base64 32-byte encryption key. Ambient shell or shared AI keys never fill in missing ones. Without `.env.dev` both features are disabled and keys are blanked, also under native `docker compose`.
- Run `compose.sh --instance NAME recreate backend` after changing the file. `.env.ai.local` and `.env.chatbot.local` are never loaded; merge their entries into `.env.dev` once, by hand, using the current `OPENROUTER_*` names.

## Project structure

```text
compose.sh          # entry point for every command
docker-compose.yml  # stack template: db, backend, seed, nginx, waker, LiveKit, Mailpit, PWA, Console
nginx.conf          # dev TLS edge routing for the stack, plus the plain-HTTP backend port
nginx-wake.conf     # 502 -> waker hand-off shared by every proxied server
waker.py            # sleep and wake sidecar (standard library only)
lifecycle.py        # instance lifecycle, ports, labels, cleanup
lib/compose.py      # snapshot generation from docker-compose.yml
lib/state.py        # private records and process leases
lib/snapshot.py     # database and media snapshots
lib/replay/         # plan.py (pure data), people, client, run; assets/ holds CC0 photos
seed.psql           # development hotel catalog seed
tests/              # unit tests, plus opt-in seed_integration.py and integration.py
```

## Conventions

### Replay and snapshots

`replay` fills a freshly seeded instance with two weeks of believable hotel operations, every record created by the same REST call a person would make. It refuses an instance that already has bookings, cash shifts or stock documents, or one someone has signed in to; replay right after `up`, and reset with `destroy --yes` then `up --build`.

```sh
./infrastructure/deployment/development/compose.sh replay                                  # business date = today
./infrastructure/deployment/development/compose.sh replay --business-date 2026-10-02 --history-days 14
./infrastructure/deployment/development/compose.sh snapshot save day-1
./infrastructure/deployment/development/compose.sh snapshot restore day-1 && ./infrastructure/deployment/development/compose.sh replay --prime
```

- The same business date always gives the same plan (`lib/replay/plan.py`). It uses 30 rooms, believable occupancy, fictional companies and contact data in ranges that cannot be issued (`@example.test` mail, spare `+990` country code, unissued tax-code block).
- Each day has three slots (checkouts and cleaning, check-ins and requests, late arrivals and cash close). Before each slot the runner recreates the backend with the clock offset that makes it read that slot and signs the staff in again. The business date may be at most seven days before today. The backend ends on wall time, also when a refused call stops the replay.
- Staff work through the real task, invoice, cash, channel and support flows; a second, external-PMS hotel gets a small live day. Replay never changes policy or edits data through catalog endpoints to make a flow pass, and prints no secrets (guest links go to a private `replay.json`, mode 600, that `--prime` reads).
- Not replayed: Agency trial requests (live reCAPTCHA), Owner notifications other than DiFlow alerts, and stock unit costs of service-order outflows.
- `snapshot save TAKE` writes a `pg_dump`, a tar of task media and `replay.json` under the private state directory. After a restore, holds expire and requests escalate as wall time moves on, so run `replay --prime`.

### Tests and cleanup

- `test` without arguments runs the frontend headless suite with the installed Node, JDK and Docker; build the backend JAR first. `frontend/tooling/verification/run-headless-live.mjs` registers its runner, processes, fixture volumes and containers under the same instance. CI namespace fixtures keep their own CI ownership; new fixture launchers must use the same registration adapter rather than container name prefixes.
- `destroy` checks for outside consumers of managed volumes and networks, stops tracked processes by UID, PID and start time, then removes only matching labelled Docker resources. A failed cleanup keeps its record for retry. No global Docker prune is used; vendor images, env files and other users' instances stay.

## Testing

No packages are installed by these commands:

```sh
python3 -m unittest discover -s infrastructure/deployment/development/tests -v
python3 infrastructure/deployment/development/tests/seed_integration.py   # opt-in: migration chain, then seed
python3 infrastructure/deployment/development/tests/integration.py        # opt-in: two real stacks, then cleanup
```

The live test starts two stacks through native Compose and checks seed completion and preservation of edits, simultaneous startup, HTTPS routes, RTC mappings, compiled Console links, DB separation, persistence, busy-port refusal, cleanup and recovery without a snapshot. It does not prove a physical phone's WebRTC path or run the full frontend suite.

## Related

- [Deployment overview](../README.md)
- [Backend](../../../backend/README.md) and [frontend verification](../../../frontend/tooling/verification/README.md)
- [Staging](../staging/README.md) for the shared pre-production environment
