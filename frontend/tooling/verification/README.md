# Verification

Live and browser test fixtures that run frontend code against a disposable backend, plus the host and gateway helpers that CI and local runs share.

## Overview

- `run-headless-live.mjs` builds a new disposable environment per run: a database, a local mail sink and a local LiveKit instance on random container names and localhost ports, then starts the packaged backend JAR. Nothing is pulled or installed, no `.env` is read and no retained provider credentials are used.
- Suites sign in through the real email OTP flow: the fixture clears the recipient's mail, requests the code, reads it from the local mail sink and verifies it. Every such suite needs `FE_HEADLESS_MAIL_URL` and `FE_HEADLESS_DB_CONTAINER`, which the runner provides.
- Browser tests (`*-browser.test.mjs`) drive built apps with Playwright; mobile native flows are in [mobile](mobile/README.md); PMS benchmarks have their own READMEs.

```text
run-headless-live.mjs ─> postgres + mailpit + livekit + backend jar (random ports)
        └─> vitest suites (headless-live, auth-live, checkin-live, pwa-smoke-live, ...) ─> cleanup
```

## Getting started

Needs Docker images `postgres:16-alpine`, `axllent/mailpit:v1.27.8`, `livekit/livekit-server:v1.13.6` and a Java 21 runtime (`JAVA_HOME/bin/java` or `java` on `PATH`). From the repository root build the current backend jar, then run from `frontend/`:

```bash
MAVEN_OPTS=-Xmx768m mvn -f backend/pom.xml -DskipTests package
pnpm test:headless-live
pnpm test:headless-live tooling/verification/auth-live.test.ts   # one file
```

Rebuild the jar after any backend source change; an old jar does not prove current behavior.

## Commands

| Command                                                       | What it does                                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `pnpm test:headless-live [file]`                              | Disposable PostgreSQL, Mailpit, LiveKit and backend, then the live suites                                      |
| `pnpm test:auth-live`                                         | `run-auth-live.mjs`: auth suite against an independently provisioned backend (environment supplied explicitly) |
| `pnpm typecheck:auth-live`                                    | Typecheck this folder (`tsconfig.json`) without a backend                                                      |
| `pnpm exec vitest run tooling/verification/pms-jev-benchmark` | Offline Jev navigation benchmark                                                                               |

Ordinary `pnpm test` skips live cases unless the runner supplies their environment. Never point `FE_HEADLESS_LIVE_URL` at a retained or production backend: the tests mutate fixtures.

## Configuration

- Fixture image versions and public paths: `tooling/ci/config.json`.
- Database, auth and provider keys are generated per run; backend media goes to a temporary directory.
- Local runs use the development lifecycle instance and its `io.stayflow.dev.*` labels; attach a run to a named instance with `./infrastructure/deployment/development/compose.sh --instance NAME test` from the repository root (`destroy` cleans that instance's fixtures). See the [development runtime](../../../infrastructure/deployment/development/README.md).

## Project structure

```text
tooling/verification/
├── run-headless-live.mjs · run-auth-live.mjs      # runners
├── live-fixtures.ts · bounded.ts                  # fixture API (login, inHouseStay, ...) and deadlines
├── *-live.test.ts                                 # live suites against the disposable backend
├── *-browser.test.mjs · *-fixture.* · *-scenario.*  # Playwright tests and their fixtures
├── server-host.mjs · pwa-gateway.mjs · landing-gateway.mjs · socket-relay.mjs   # hosts and gateways
├── diflow-sink.mjs · fixture-evidence.mjs · cleanup.mjs                          # sink, failure evidence, cleanup
├── mobile/                                        # Android (Waydroid/Maestro) and iOS flows
├── pms-jev-benchmark/ · pms-selector-benchmark/   # PMS navigation benchmarks
└── tsconfig.json
```

## Conventions

- Each test that needs a guest stay creates one through the desk API (`inHouseStay()`); never borrow a seeded stay, task or chat. Suites rely only on the seeded accounts and property catalog.
- Every fixture call goes through `bounded()` with a deadline (API 15 s, Mailpit and psql 10 s, `assertFixtureAlive()` probes 5 s). Deadlines are failure detectors: no retries, and never raise them to fit a slow run.
- The disposable backend adds JDBC guard rails (`socketTimeout`, `lock_timeout`, `statement_timeout`), fixture only; production config stays untouched.
- Action-OTP cooldown is actor-wide: one assertion verifies HTTP 429 and `Retry-After`; between other scenarios the fixture ages only open verification challenges in its own database by 61 seconds. It never changes OTP secrets, proof binding or business responses.
- Servers bind port `0` and report the real port (`server-host.mjs` reads the actual `Local:` URL). Explicit ports (`FE_HEADLESS_PORT`, standalone gateways) fail if occupied. Namespace-only services claim ports through `claimHeadlessServicePorts`.
- Host owners kill their detached groups on SIGINT, SIGTERM and exit; resource cleanup continues after individual errors and bounds each disposer to 10 seconds. SIGKILL cannot run cleanup; runner containers are prefixed `stayflow-fe-{db,mail,voice}-`.
- A failed run keeps redacted evidence under `frontend/test-results/ci/fixture-evidence/<fixture>/` (backend log tail, container logs, thread dump, `summary.txt`). Tokens, passwords, OTPs and generated secrets are redacted.
- `analytic-outbox-live.test.ts` uses a local DiFlow sink to prove the outbox contract over HTTP; it does not prove DiFlow ingestion, which is checked on the dev stack by reading DiFlow with `SELECT` only. Never insert into `diflow_outbox` or call DiFlow directly.
- Passing here does not prove external email delivery, FCM, microphone or WebRTC media, Android builds or device permissions; those need separate provider or device verification.

## Testing

- CI runs these suites through `tooling/ci/e2e.sh` and `e2e.mjs`: PR smoke or release full suite, every required test must pass without skips, the PWA build artifact is reused (`FE_PWA_PREBUILT=1`) and a pinned Playwright container supplies Chromium. See [CI scripts](../ci/README.md).
- `pwa-development-live.test.ts` (development StrictMode regression) runs separately through `run-headless-live.mjs`, not in the production browser CI suite.
- Console route lanes check public landing pages through `landing-gateway.mjs` and `landing-public.mjs`.
- Unit tests of this folder's helpers: `*.test.mjs` and `bounded.test.ts`, run by `pnpm test`.

## Related

- [CI scripts](../ci/README.md) · [Mobile verification](mobile/README.md) · [Jev benchmark](pms-jev-benchmark/README.md) · [Selector benchmark](pms-selector-benchmark/README.md) · [Frontend workspace](../../README.md)
