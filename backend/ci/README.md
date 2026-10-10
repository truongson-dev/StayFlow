# Backend CI scripts

Python and shell scripts that plan, test, scan, package and record evidence for the backend in CI. Used by `.github/workflows/ci-backend.yaml` and by contributors who want to run the same checks locally.

## Overview

- This folder owns backend CI execution and policy. Workflow YAML in `.github/workflows/` owns orchestration; `infrastructure/deployment/production/backend/` owns host-side blue/green operations.
- Event rules, branch flow, merge gates and 24-hour evidence reuse are described once in the [CI guide](../../.github/README.md).
- Tests are decided by source, the image by record: a fresh evidence record for the same fingerprint proves every check, so release events reuse it instead of repeating tests.

```text
                 plan ──┬── build, format-lint, sast, dependencies   (checks=true)
                        ├── secrets                                  (not inherited)
  branch-policy ────────┴── image: package JAR → build → scan → push (publish=true)
                                   │
  merge-gate: validate every planned outcome → record LAST → verify-record (release)
```

## Commands

From the repository root:

| Command | What it does |
| --- | --- |
| `python3 -B -m unittest discover -s backend/ci/tests` | Policy, plan and evidence regression tests; no production access |
| `python3 backend/ci/migrations.py check` | Expand-only migration policy against the real migrations |
| `python3 backend/ci/migrations.py freeze` | Add released migrations to `migration-baseline.json` (release PR) |

From `backend/`:

| Command | What it does |
| --- | --- |
| `python3 ci/test.py small` | Domain, component and architecture tests; no PostgreSQL |
| `python3 ci/test.py unit` / `architecture` | One of the small tiers |
| `python3 ci/test.py integration [--shard 1/3]` | PostgreSQL integration classes; set `AUTH_TEST_DATABASE_{URL,USERNAME,PASSWORD}` to a disposable database first |
| `python3 ci/test.py migration` | Migration chain and upgrade tests |

Local runs compile current source. `gate.py` and `evidence.py` provide `--help` without CI credentials.

## Configuration

- `BE_INTEGRATION_SHARDS` (default 3) and `BE_TEST_PARALLELISM` (default 5), each 1 to 16; workflow variables `CI_BE_INTEGRATION_SHARDS` and `CI_BE_TEST_PARALLELISM`.
- `BE_TEST_TIMINGS`: alternative timings file (default `.ci-cache/test-timings.json`). Timings only place classes into shards, never decide inclusion.
- `CI_REMOTE_BACKEND=true` on a non-release manual run offloads compile and tests to the dedicated SSH worker; needs variable `CI_REMOTE_HOST` and secrets `CI_REMOTE_KEY`, `CI_REMOTE_KNOWN_HOSTS`. Host provisioning is in the [runner guide](../../infrastructure/ci/runner/README.md).
- Compile reuse by the frontend journeys: `CI_BACKEND_REUSE`, `CI_API_URL`, `CI_REPOSITORY`, `CI_SOURCE_SHA`, `CI_EVENT`, `CI_REF`, `CI_BASE_REF`, `CI_RUN_ID`, `CI_RUN_ATTEMPT`, `CI_ACTIONS_TOKEN` (mapped from `GITEA_TOKEN`) and `CI_BACKEND_WAIT_SECONDS`.
- Image publication uses `REGISTRY_USER` (variable) and `REGISTRY_TOKEN` (secret).

## Project structure

| Script | Responsibility |
| --- | --- |
| `policy.py` | Tracked backend input fingerprint, event modes and 24-hour validity |
| `plan.py` | Decide checks by source and image publication by record |
| `gate.py` | Require exact planned check outcomes and release readiness |
| `evidence.py` | Append-only Gitea evidence, SBOM integrity and verified image digests |
| `pin.py` | Command line of the staging pin of the image an rc ran (`pin.py publish`, `resolve`); the logic is `infrastructure/ci/lib/pin.py` |
| `verify.py` | Compile once; run isolated test partitions and the JAR scan concurrently |
| `build.sh`, `package.sh` | Compile and package once; package the release JAR without compiling tests |
| `compiled.py`, `consume_compiled.py` | Stamp and validate compiled inputs; let frontend journeys consume the backend JAR |
| `portfolio.py`, `test.py`, `timings.py` | Classify every test, select tiers, balance integration shards, reject incomplete reports |
| `impact.py` | Conservative PR impact selection of integration classes |
| `migrations.py` | Migration policy; `migration-baseline.json` and `contract-allowlist.json` are its data |
| `scan.sh`, `semgrep.py`, `install-tool.sh` | Migration check, lint, secrets, SAST, dependency and application CVE scans; pinned tool installs |
| `image.sh` | Build the image from the packaged JAR, scan, push and clean up |
| `remote.py`, `fixtures.py` | Optional remote worker and disposable PostgreSQL fixtures |
| `tests/` | Regression tests for the scripts above |

The Gitea client, workflow outputs, rc-tag grammar, evidence rules and release-sync are not here: they are shared with the frontend lane, staging and the prod seal in [`infrastructure/ci/lib`](../../infrastructure/ci/README.md) and imported as `from lib import ...`.

## Conventions

- Plan modes (`check`, `publish`, `promote`, `sync`) describe events; executable commands use verb-object names such as `gate.py finish` and `evidence.py verify-record`.
- `migrations.py check` runs in the `format-lint` job. Its unit tests build a temporary tree and run in `branch-policy`, whose sparse checkout holds only `backend/ci/` and `infrastructure/ci/` (`lib`, `runner`, `tests`): a test must never read the real migrations.
- Required suites reject empty discovery, failures, errors, skips and missing selected classes. `live` and `performance` stay outside required CI. A skipped test is never counted as coverage.
- Impact selection may only widen: shared, resources, build, unknown or mixed changes select the full integration portfolio; small, architecture and migration tests always run.
- Compile artifacts are never release evidence. Neither test results nor a shared writable build directory are reused between jobs.
- Disposable PostgreSQL fixtures carry an owner label (`io.stayflow.ci.owner`, or `io.stayflow.ci.remote` on the SSH worker) so a dead owner's fixtures can be swept; `fixtures.remove_fixture` verifies the label of the mode it runs in.
- Trivy (HIGH and CRITICAL), ktlint, Gitleaks and Semgrep block merges; scanner errors fail too. No suppression baseline is added to make findings pass. `.gitleaks.toml` allowlists only exact public identifiers.
- Do not replace the Maven `copy-dependencies` scan with `trivy fs pom.xml`: it omits test and provided scopes.

## Testing

- `python3 -B -m unittest discover -s backend/ci/tests` covers these scripts.
- Workflow conditions can be exercised without publishing using `python3 -B backend/ci/tests/workflow_experiment.py --runner <path to act_runner> --output <dir>`.
- Every change to a workflow or script also runs the [CI guide](../../.github/README.md#verification) verification commands.

## Related

- [CI guide](../../.github/README.md)
- [Backend README](../README.md)
- [Frontend CI tooling](../../frontend/tooling/ci/README.md)
- [CI runner](../../infrastructure/ci/runner/README.md)
