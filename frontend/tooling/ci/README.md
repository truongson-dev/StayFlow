# Frontend CI scripts

Node, Python and shell scripts that execute the frontend CI jobs: planning, source checks, browser and native suites, release builds, gates and evidence. Workflow YAML only coordinates them.

## Overview

- YAML (`.github/workflows/ci-frontend.yaml`, see the [CI guide](../../../.github/README.md)) owns triggers, job order and cache/artifact transport; this directory owns execution.
- Native scenarios belong in `app/mobile/tests/android/`; browser scenarios live in [tooling/verification](../verification/README.md).
- Test placement follows [TESTING.md](TESTING.md): test at the lowest boundary that can show the behavior.

```text
plan ─┬─ tests (checks, e2e, ios, sast, cve, secrets) ─────────────┐
      ├─ build-web   (pwa, console, extension) ───────────────┐    │
      ├─ build-aab   (release key + Google Play internal)     ├─ release-manifest ─ merge-gate
      └─ build-ipa   (signing + TestFlight)                   ┘
```

## Project structure

| Entry point                                                                         | Responsibility                                                                                                     |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `policy.py`, `plan.py`                                                              | Input identity, affected apps, branch mode, 24-hour reuse                                                          |
| `gate.py`                                                                           | Exact required job and source-check outcomes; failed checks or publication block merge                             |
| `check.mjs`, `scan.sh`, `audit.mjs`, `cve-exceptions.json`                          | Format, lint/FSD, types/contracts, unit tests, builds, security; reviewed CVE exceptions (each expires on `until`) |
| `install.mjs`                                                                       | Dependency install with a deadline and one timeout-only retry on the frozen lockfile                               |
| `e2e.mjs`, `e2e-pipeline.mjs`, `e2e-suites.mjs`, `suite-pipeline.mjs`, `routes.mjs` | Builders, backend preparation, suite dispatch, route and asset probes                                              |
| `browser-shards.mjs`, `test-shards.mjs`                                             | Measured sharding of browser lanes over one bounded worker pool                                                    |
| `test-portfolio.json`, `test-portfolio.mjs`, `run-tests.mjs`, `test-report.mjs`     | Explicit lanes, small-test discovery, exact report coverage                                                        |
| `impact.py`, `impact-rules.json`, `test-impact.mjs`                                 | Change-based test selection for known leaf features                                                                |
| `ui-components.mjs`                                                                 | Shared UI checks without backend or application builds                                                             |
| `mobile.mjs`, `mobile.sh`, `android-report.py`, `toolchain.sh`, `android-cache.sh`  | Disposable Android build/JVM container, APK, Robolectric, strict reports, cache                                    |
| `waydroid.mjs`, `waydroid-prepare.sh`, `remote-device.mjs`, `remote-entry.mjs`      | Exclusive device lease, APK install, Maestro matrix, cleanup proof                                                 |
| `processes.mjs`, `cleanup.mjs`, `fixture-watchdog.mjs`, `watchdog.mjs`              | Child process and run-owned resource lifecycle                                                                     |
| `artifact.sh`, `image.sh`, `console_asset_check.py`, Dockerfiles                    | Package checked web outputs, scan/SBOM, push and clean images, Console asset gate                                  |
| `evidence.py`                                                                       | Publish and verify image digests, SBOMs and CI evidence                                                            |
| `bootstrap.sh`, `config.json`                                                       | Pinned package setup, tool and service images, public build paths                                                  |
| `release/`                                                                          | Release build lane: `config.json`, `artifacts.py`, `web.sh`, `extension.sh`, `aab.sh`, `ipa.sh`                    |
| `symbol-impact/`                                                                    | Report-only experiment, see [its README](symbol-impact/README.md)                                                  |

The Gitea Packages and Actions clients, workflow outputs, evidence rules and release-sync come from [`infrastructure/ci/lib`](../../../infrastructure/ci/README.md) (`from lib import ...`); only this lane's own decisions stay here.

## Commands

From `frontend/`, after a frozen install, to run the same tiers locally:

```bash
node tooling/ci/check.mjs portfolio
node tooling/ci/check.mjs unit
APPS='["mobile"]' node tooling/ci/check.mjs unit shipped   # app and package tests only, no CI tooling tests (iOS dev client)
APPS='["pwa"]' SUITE=smoke node tooling/ci/ui-components.mjs
# Needs the current backend JAR and the pinned local Docker images:
APPS='["pwa"]' SUITE=smoke node tooling/verification/run-headless-live.mjs --service service-core
```

Other services are `service-checkin` and `service-mobile`; each invocation owns and removes its own database.

From the repository root, CI-policy regressions:

```bash
python3 -B -m unittest discover -s frontend/tooling/ci/tests -p 'test_*.py'
python3 -B frontend/tooling/ci/tests/test_console_asset_check.py
python3 -B frontend/tooling/ci/console_asset_check.py IMAGE --report <path>.json
```

`tests/workflow_experiment.py --runner <act_runner> --output <new dir>` checks workflow ordering and failure propagation with local stand-ins; it never publishes or deploys.

## Configuration

- `config.json`: public origins and base paths; changing them invalidates reusable proof. Playwright's image version must match the installed package.
- Worker budgets (bounded 1..16): `FE_BROWSER_SHARDS` (default 3, shared by browser components and journeys), `FE_BUILD_WORKERS` (2), `FE_SERVICE_WORKERS` (1), `FE_UNIT_WORKERS` (2); `FE_TEST_TIMINGS` overrides the optional placement-timing file `.ci-cache/browser-timings.json`. Do not raise them blindly: one shared runner has PID and memory limits.
- `release/config.json` lists each artifact's fingerprint inputs.

## Conventions

- Tests and builds are separate lanes. A test lane never publishes; a build lane never decides test selection.
- A required check is never skipped silently: `gate.py` requires the original step outcomes to be `success` (`continue-on-error` only lets the other results be collected); missing, skipped, cancelled or unknown fails.
- Narrower test selection never removes builds, source checks or security gates; missing selection metadata means full coverage, malformed metadata fails, and selected files must match reported files exactly. Timing hints are placement data, never pass evidence.
- Release builds are fingerprinted per artifact (`git ls-tree` of inputs plus build values; prose and the workflow file are not inputs). A stored record that verifies is reused regardless of age; otherwise only that artifact builds. Package versions are write-once: a `409` is accepted only for identical bytes.
- Store builds (AAB to Google Play internal, IPA to TestFlight internal) are required and hard-fail: no `continue-on-error`, no manifest and no staging deploy of that rc when one fails. The upload step first asks the store whether the build exists, so a plain rerun recovers; the receipt is written after delivery.
- `release-manifest` writes `stayflow-release-frontend/<commit>/manifest.json` only when every build exists and both store builds are delivered; unknown fields invalidate it; the first manifest for a commit wins. The AAB and IPA are referenced, never release files.
- Android `versionCode` is the Gitea run number; iOS `CFBundleVersion` is `<N-1>.<run>` with `N` from `app.json` `ios.buildNumber`. Production keeps the bare `N`. Bump `N` before staging a release whose production build `N` already exists.
- Signing keys, Firebase files and store credentials reach only the build or upload step that needs them, are kept away from prebuild and checks, and exist only for same-repository release PRs and release pushes. A secret is not a fingerprint input: change a build input to rebuild after rotating one.
- `io.stayflow.ci.owner` is set only by `docker run --label` / `volume create --label`, never by an image build; `cleanup.mjs` removes only containers whose owner differs from their image's.
- Console image check: every packaged landing file must be readable and byte-exact over HTTP and a missing file must return 404 (`console_asset_check.py`); the Next runtime recipes copy public assets with `--chown=node:node`.
- Android Gradle caches are job-private and restored/saved through Actions; Robolectric outcomes are never reused, every required JVM test runs for the current run. A failed initial run must not freeze an incomplete cache snapshot.
- A `main` sync into `release/**` uses `infrastructure/ci/lib/release_sync.py`: the tree must match the parent and both latest release workflows must have succeeded, otherwise the normal flow runs.

## Related

- [CI guide](../../../.github/README.md) · [Test portfolio](TESTING.md) · [Verification](../verification/README.md) · [CI runner](../../../infrastructure/ci/runner/README.md) · [Frontend workspace](../../README.md)
