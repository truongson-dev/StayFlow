# CI runner

Patched Gitea `act_runner` build plus the host-side helpers (metrics, cleanup, remote test worker, Android GPU supervisor) that run StayFlow CI on the service server and the test worker. Maintained by whoever operates the CI hosts.

## Overview

- Upstream: `https://gitea.com/gitea/act_runner.git`, commit `e5e53c732ed825791e2a1325dc1ae3845358acbb` (v0.6.1). Three zero-context patches apply to that exact checkout and are required on **every** StayFlow runner, including native Linux and macOS ones:
  - `cache-isolation.patch`: reuses clean immutable action checkouts and removes the shared writable hosted tool cache, so tool installation stays inside each job container.
  - `secret-masking.patch`: expands configured secrets and dynamic masks (multiline, CRLF, compact JSON, sensitive JSON fields) before local logging and Gitea log upload. Never enable `--insecure-secrets`.
  - `runtime-token-isolation.patch`: gives each task its own copy of the environment map so concurrent tasks never share `ACTIONS_RUNTIME_TOKEN`. `TestTaskEnvs*` in the Dockerfile covers it; run with `-race` when changing the patch.
- Two repo-scoped runner pools run in the rootless CI Docker engine: `stayflow` (16 standard slots) and `stayflow-heavy` (16 heavy slots, used by build, E2E and release packaging). A slot belongs to one job, not a whole PR; no CPU or RAM caps.
- Never mount the production Docker socket into a runner or job.
- Android journeys lease the [Waydroid device](../waydroid/README.md) on the service server; the dedicated test worker runs the GPU device described below.

## Getting started

Build the runner from the patched upstream checkout:

```sh
git apply --unidiff-zero cache-isolation.patch
git apply --unidiff-zero secret-masking.patch
git apply --unidiff-zero runtime-token-isolation.patch
cp Dockerfile <upstream checkout>/ && docker build <upstream checkout>
```

The Docker build runs the patch regression tests. Replace binaries by draining only the four repository-scoped StayFlow runners, keeping registration, config and caches, and re-enabling them after verifying version, hash and idle/online state. After recovery, preload the image digests in `../images/manifest.json` into the rootless engine before starting the runner services.

## Commands

On the service server the stack is `/opt/stacks/infrastructure/gitea-runner`; use its `runnerctl` wrapper.

| Command | What it does |
| --- | --- |
| `runnerctl` | Wrapper around the runner stack on the service server |
| `python3 cleanup.py --dry-run` | List stale disposable containers, volumes and old images that cleanup would remove |
| `python3 cleanup.py` | Remove them (run daily by a systemd unit) |
| `python3 metrics.py` | Sample host and container CPU, RAM and disk IO each second (run continuously by a systemd unit) |
| `python3 -B -m unittest discover -s infrastructure/ci/tests -v` | Regression tests of `remote-host.py`, `frontend.py`, `frontend-worker.py`, `android-gpu.py` and `../waydroid/lease.py` (from the repository root; no host access) |

`cleanup.py` removes stale disposable task containers and volumes (volumes need age over 24 hours and no reference), labelled CI PostgreSQL volumes, untagged images, and images older than 7 days that are a commit sha, `manual-*` or `<none>`, then caps the BuildKit cache at 20 GB. Private config and registration files stay in the stack, outside Git. There is no total cache byte quota: monitor disk usage.

## Project structure

```text
Dockerfile                          # builds the patched runner and runs the patch tests
cache-isolation.patch  secret-masking.patch  runtime-token-isolation.patch
cleanup.py  metrics.py              # service-server maintenance, run by systemd
remote-host.py                      # backend test worker (forced SSH command)
frontend-worker.py  frontend.py     # frontend lanes on the test worker, and their dispatcher
android-gpu.py                      # persistent Android CI device supervisor
runnerctl
```

## Conventions

### Two-server PR execution

- The test worker is an execution worker, not a polling runner. The service-server job owns dispatch, evidence validation and fallback.
- Install `remote-host.py` outside job checkouts at `~/.local/share/stayflow-ci-worker/remote-host.py`, and bind its dedicated SSH key to it with a forced command and `restrict`; no port-forwarding options belong on that line.
- The worker clones the read-only repository from the job's Gitea address and accepts only `http(s)://<host>[:<port>]` where the host is a Tailnet IPv4 (`100.64.0.0/10`) or `*.ts.net` name. If it cannot reach Gitea the probe fails and the bounded fallback runs the lane on the service server.
- Same-repository PRs into `develop` and explicit manual checks use the worker when `CI_REMOTE_BACKEND=true`; forks and release publishing stay local. Frontend lanes need `frontend-worker.py` beside `remote-host.py` plus a `frontend-tools.json` with absolute `tools` and `cache` directories.
- Connection timeout is 10 seconds with at most three attempts; a lost heartbeat terminates the worker and its services. A completed failing test is a failure and is never retried as transport recovery.
- Every lease owns its Docker objects through `io.stayflow.ci.remote=<lease>` and never carries `io.stayflow.ci.owner`, otherwise the frontend orphan sweep on the same host would delete a running backend job's databases.
- Remote evidence must carry source, run and lease identity and successful stage reports, and records its actual host, duration and device placement.

### Persistent Android CI

- `stayflow-ci-android-persistent` is a dedicated long-lived Android device on the test worker, separate from the development container `stayflow-redroid`. **Coding agents and cleanup scripts must not stop, down, remove, prune, repurpose or attach manual sessions to it.** Changing its image, configuration or recreating it needs explicit operator authorization.
- Labels: `io.stayflow.ci.android=persistent-v1`, `io.stayflow.lifecycle=keep-running-do-not-cleanup`, `io.stayflow.purpose=exclusive-native-ci-not-development`. Restart policy is `unless-stopped`.
- Only `android-gpu.py`, under the exclusive `android-gpu.lock`, may use it. Status and log inspection is read-only and safe.
- Each lease uninstalls only `com.diid.stayflow`, installs the exact current APK, and on cleanup removes the app and private reverse tunnels; Android stays alive. Cleanup failures block CI. `runtime.json` and `cleanup.json` record `persistent`, `reused`, `appCleared` and `released`.
- adb uses the worker-private socket `android-ci-adb.sock`, never the host's shared server on port 5037.
- Native CI sets all three Android animation scales to zero before launching the app and records them in `runtime.json`.
- A setup or transport failure returns exit code 75 and falls back to the Waydroid device; once tests start, assertion failures stay red.

### Secret-safe logs

- Verify masking with a local `act_runner exec -i -self-hosted` workflow using synthetic multiline and JSON secrets, for success and failure, before deploying a runner change.
- Adding `::add-mask::` inside a workflow is too late for an already emitted environment banner.
- When purging exposed task logs, follow Gitea's log-expiration semantics (remove the stored log, clear indexes, set `log_expired`); never delete whole runs, and keep results and artifacts.

### CI fixtures

- Disposable PostgreSQL fixtures use `fsync=off` in CI; they are rebuilt per job and do not validate crash recovery.
- Gradle uses job-private directories restored and saved through Actions; no shared writable Gradle home between concurrent jobs.

## Related

- [CI guide](../../../.github/README.md)
- [Waydroid device host](../waydroid/README.md)
- [Backend CI](../../../backend/ci/README.md) and [frontend CI](../../../frontend/tooling/ci/README.md)
