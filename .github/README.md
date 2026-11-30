# CI: test, build and publish

Gitea Actions workflows and composite actions that check every change, build each artifact once and gate what reaches `develop`, `release/*` and `main`. Read it to learn what a change runs, what blocks a merge and what is published.

## Overview

- Workflows orchestrate jobs; scripts own execution (`backend/ci`, `frontend/tooling/ci`, `infrastructure/deployment/ci-checks`).
- CI builds once per artifact; Staging and Prod seal reuse those artifacts; CD on `main` only delivers.
- Two independent merge gates protect `develop` and `release/**`: **CI Backend / Backend merge gate** and **CI Frontend / Frontend merge gate**.
- Evidence (digests, SBOM hashes, check results) is recorded in Gitea Generic Packages and is reusable for 24 hours.

## Branch flow

```text
PR targeting develop or release/*
  -> independent backend/frontend workflows and their merge gates
  -> deployment checks when deployment inputs change

PR develop -> release/vX.Y.Z and push to release/vX.Y.Z
  -> content inherited from protected develop: status gates, plus a scanned backend image
  -> release-only content: full backend/frontend/deployment validation and publication
  -> release CI builds once per artifact: backend image, PWA/Console images, staging IPA/AAB/zip

tag vX.Y.Z-rc.N on the release head -> Staging (manual) -> pin of the image it ran
  -> fix on release/* -> new rc -> Staging again ... until QA accepts the last rc

Prod seal (manual, release/vX.Y.Z, before merging into main)
  -> refuses unless the release head's tree == the last staged rc's tree
  -> reuses that rc's images; builds the prod app files once into the write-once distribution ledger
  -> seal stayflow-prod-seal/<tree>/seal.json + annotated tag vX.Y.Z-prod.N

merge release/vX.Y.Z -> main (same tree)
  -> CD only, nothing is built: CD Backend, CD Web, CD Distribution read the seal of main's tree
  -> no seal: "Chưa có prod seal cho tree này" and every CD job stops
```

- Merging into `develop` starts no further CI run. Branch protection requires an up-to-date PR and green merge gates; direct pushes and admin overrides are blocked.
- PR checks do not run on `main`. `main` only delivers: each CD workflow first runs `infrastructure/deployment/production/seal.py resolve` and fails closed without a seal. See [the Prod seal flow](../infrastructure/deployment/production/README.md#cd-prod-seal-và-main); `.github/tests` asserts that main-triggered workflows contain no build commands.
- Before merging a release into `main`, merge `main` into `release/vX.Y.Z` (`block_on_outdated`). An unchanged-tree merge is verified by `infrastructure/ci/lib/release_sync.py` against the previous successful release workflows and skips all checks and builds (`sync` plan); the staged rc and its seal stay valid.
- `release/**` accepts PRs only from `develop`; to fix a release, merge the fix into `develop` and cut again.
- Manual runs: on a non-release branch both CI workflows run every source check without publishing; on `release/*` they run full release validation and publication.

## Pull request execution

- A PR into `develop` runs CI Backend and CI Frontend on changed sources only; a `develop -> release/*` PR keeps lightweight plan, policy and gate statuses green and still builds, scans and publishes the backend image.
- Selection only widens: unknown paths, shared UI, schema, bootstrap, auth and build configuration select broad coverage. Release and manual runs ignore narrowing and run everything.
- Jobs run on the `stayflow` (standard) and `stayflow-heavy` runner pools, 16 slots each; a newer commit cancels only the previous run of the same workflow and ref.
- Native iOS tests run on `mac-server` whenever Mobile is selected; repository variable `ENABLE_MAC_TESTS=false` disables them explicitly (release evidence then records `ios: skipped`).
- Fork PRs receive no device credential and fail closed; open release PRs from branches of this repository.

## Checks and coverage

| Area | Required checks |
| --- | --- |
| Backend | ktlint; Maven compile/package; unit, PostgreSQL integration, migration and architecture tests; Gitleaks; Semgrep; Trivy dependency and JAR CVEs |
| Frontend | Prettier; ESLint/FSD; types and contracts; small and component tests; real service/API contracts; app builds and journeys; Gitleaks; dependency audit; Trivy lockfile CVEs; Semgrep |
| Published images | Trivy HIGH/CRITICAL and CycloneDX SBOM before push |

- Trivy and the dependency audit block HIGH and CRITICAL; Gitleaks and Semgrep block every finding; scanner errors fail. No suppression baseline is added to make findings pass.
- Required tests must be non-empty with no failures, errors, skips or todos. Provider-dependent `live` and `performance` backend suites are outside required CI.
- Test pyramid: put each business edge case at the lowest useful boundary (domain and use-case tests, then real client to API to isolated DB, then selected web and Android journeys). A browser alone does not make a test end-to-end. Every escaped failure gains a regression at the lowest layer that can catch it.
- Android journeys run six flows in Vietnamese on a Waydroid device (see [Waydroid host](../infrastructure/ci/waydroid/README.md)); iOS runs XCTest UI scenarios.

## Publication and reuse

- Backend images package the release source's JAR without recompiling tests; frontend images package the checked PWA and Console outputs. All scans pass before push.
- Reuse needs matching input fingerprints, successful checks, valid SBOMs, existing registry digests and evidence younger than 24 hours. A cache hit is not release evidence.
- Release CI App Store signs the staging IPA and uploads it to TestFlight, and uploads the signed staging AAB to the Google Play `internal` track. Both are required: a failure turns release CI red and the rc is not staged. Details in [frontend CI](../frontend/tooling/ci/README.md).
- CD never builds: CD Backend deploys the sealed backend image (`DEPLOY_ENABLED`), CD Web switches the sealed PWA and Console digests (`WEB_DEPLOY_ENABLED`), CD Distribution uploads the sealed ledger files to the stores and, with `DISTRIBUTION_RELEASE_ENABLED`, attaches them to the Gitea release.
- Required configuration: variable `REGISTRY_USER` and secret `REGISTRY_TOKEN` with container and generic-package access.

## Cache and cleanup

- Cache keys name content, never the run: Maven by POM, wrapper and `backend/ci/*.sh`; Gradle by lockfile and Android CI config; tools by version; advisory databases by day or four-hour window (the `CI Advisory Cache` workflow refreshes Trivy databases on the default branch).
- Tools (Java 21, Node, Corepack-pnpm, checksum-verified CLIs) restore through `.github/actions/setup-*` into a private per-job cache. Never reintroduce a shared writable tool cache, and never cache registry credentials, `node_modules` or test outcomes.
- Jobs delete their own fixtures, databases, containers, volumes and networks, also on failure. Never globally prune Docker or touch another job's resources.
- Runner state and operations live on the service server; see the [runner guide](../infrastructure/ci/runner/README.md). The Android toolchain image is pinned by digest in `frontend/tooling/ci/config.json`; update it in its own PR, never rebuild it in application CI.

## Where to change behavior

| Location | Responsibility |
| --- | --- |
| `workflows/ci-backend.yaml`, `workflows/ci-frontend.yaml`, `workflows/ci-ios.yaml`, `workflows/ci-deployment.yaml` | PR/push checks, merge gates and release publication |
| `workflows/ci-advisory-cache.yaml` | Scheduled vulnerability database refresh |
| `workflows/staging.yaml`, `workflows/staging-down.yaml` | Manual rc staging and its backend pin; staging teardown |
| `workflows/prod-seal.yaml` | Manual Prod seal: tree equals last staged rc, prod app builds, seal and `vX.Y.Z-prod.N` |
| `workflows/cd-backend.yaml`, `cd-web.yaml`, `cd-distribution.yaml`, `cd-ios-notice.yaml`, `cd-extension-check.yaml` | Main delivery from the seal only; iOS update notice; Chrome connection check |
| `workflows/ops-backend.yaml` | Manual `status`, `retire`, `switch` or `unretire` over SSH |
| `actions/setup-java`, `setup-frontend`, `setup-tools` | Cached tool installation |
| [infrastructure/deployment/production](../infrastructure/deployment/production/README.md) | `seal.py`, `deploy-web.sh`, backend blue/green scripts |
| [infrastructure/deployment/distribution](../infrastructure/deployment/distribution/README.md) | Prod app build and store upload |
| `infrastructure/deployment/ci-checks` | Scripts of the CI Deployment checks (shell syntax, executable bits, Compose YAML, staging test gate) |
| [backend/ci](../backend/ci/README.md) | Backend planning, checks, test partitions and evidence |
| [frontend/tooling/ci](../frontend/tooling/ci/README.md) | App selection, frontend checks and image publication |
| [frontend/tooling/verification](../frontend/tooling/verification/README.md) | Browser and native scenarios, disposable backend fixtures |

Branch protection: require `CI Backend / Backend merge gate (pull_request)` and `CI Frontend / Frontend merge gate (pull_request)` on `develop` and `release/**`, one protection rule per branch pattern. Do not require them on `main`, where they do not run.

## Verification

From the repository root:

```sh
python3 -B -m unittest discover -s .github/tests -v
python3 -B -m unittest discover -s infrastructure/ci/tests -v
python3 -B backend/ci/tests/test_pipeline.py
python3 -B frontend/tooling/ci/tests/test_pipeline.py
python3 -B frontend/tooling/ci/tests/test_toolchain.py
```

For workflow changes also run actionlint (`.github/actionlint.yaml`) and the workflow-engine regression commands in each script README. These fixtures prove ordering and failure propagation, not real workloads; use a check-only branch or manual run for real measurements, and do not run release publication to benchmark PR CI.
