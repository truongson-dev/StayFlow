# Deployment

Scripts, Compose files and runbooks for every StayFlow runtime outside CI: local development instances, the staging QA environment, production and the store distribution tooling. For operators and release owners.

## Overview

- Production is real blue/green for the backend (two colors behind `stayflow-nginx`, one PostgreSQL). PWA, Console (which also serves the website), LiveKit and the database run as a manual Compose stack. The repository holds scripts and templates only; host state lives outside git.
- Nothing is built at deploy time. CI builds each artifact once, Staging runs the artifacts of an rc tag, Prod seal records them, and CD on `main` only delivers what the seal names.
- The backend image comes from [backend/Dockerfile](../../backend/Dockerfile). [CD Backend](../../.github/workflows/cd-backend.yaml) resolves `images.backend` from the seal (`production/seal.py resolve`) and never builds; see [production CD](production/README.md#cd-prod-seal-và-main).

```text
CI (build once) -> Staging (rc tag, QA) -> Prod seal (manual) -> merge to main
                                                                  |-- CD Backend      -> production/backend/bg.sh   (blue/green)
                                                                  |-- CD Web          -> production/deploy-web.sh   (PWA, Console)
                                                                  '-- CD Distribution -> stores, Gitea release
```

## Structure

| Folder | Read it for |
| --- | --- |
| [development](development/README.md) | Local and worktree development instances, clock offset, AI provider |
| [staging](staging/README.md) | The single QA environment fed by rc tags: ports, tunnel, seed, clock offset |
| [production](production/README.md) | Blue/green backend, manual Compose stack, tailnet-only Admin, monitoring, Prod seal and CD |
| [distribution](distribution/README.md) | Production app builds and store upload (Chrome, Google Play, App Store) |
| `ci-checks` | Scripts that CI Deployment runs: shell syntax, executable bits, Compose YAML, inherited-validation plan and the staging test gate |

## Host prerequisites

- Production host: Docker Engine with Compose v2, `flock`, `curl`, `python3`; pull access to the image registry with a read-only package token; an SSH user that CD logs in as, allowed to run Docker and to write `/srv/stayflow`.
- A reverse proxy or firewall in front decides what reaches the public listener; TLS is terminated at the edge nginx, not by the backend nginx.
- Host state (`/srv/stayflow/state`, secrets, backups, `history.log`) is never in git and never overwritten by CD. The full layout and first run are in the [production guide](production/README.md).

## Configuration

Set in Gitea repository settings. Names only; values never go into git, chat or logs.

| Kind | Name | Used by |
| --- | --- | --- |
| Variable, secret | `REGISTRY_USER`, `REGISTRY_TOKEN` | CI publication, Staging, Prod seal, CD (package and image access) |
| Secret | `PROD_SSH_KEY`, `PROD_SSH_KNOWN_HOSTS` | CD Backend, CD Web, Ops Backend |
| Variable | `PROD_SSH_HOST`, `PROD_SSH_USER` | Same |
| Variable | `DEPLOY_ENABLED`, `WEB_DEPLOY_ENABLED`, `DISTRIBUTION_RELEASE_ENABLED` | Per-lane delivery switches on `main`, default off |

Until a switch is `true` its lane delivers nothing. Staging and distribution variables are listed in their own READMEs. [Ops Backend](../../.github/workflows/ops-backend.yaml) runs `status`, `retire`, `switch` or `unretire` over the same SSH connection.

## Operations

- Deploys, rollbacks and color retirement: [Backend blue/green](production/README.md#backend-bluegreen). Readiness is `/actuator/health/readiness` on management port 8081; the new color is verified before the switch and watched for one hour afterwards, with automatic rollback.
- Schema changes are not rolled back by switching color: both colors share one database, so migrations must stay expand-only and compatible with the previous release.
- Admin is reachable only over the tailnet listeners; see [Admin over tailnet only](production/README.md#admin-over-tailnet-only).

## Testing

Each folder has a `tests/` directory run with `python3 -B -m unittest discover -s <folder>/tests -v` from the repository root (`development`, `staging`, `production`, `distribution`, `ci-checks` under `infrastructure/deployment/`). CI Deployment runs the folder whose paths changed. See the [CI guide](../../.github/README.md#verification).

## Related

- [CI guide](../../.github/README.md)
- [Backend README](../../backend/README.md)
- [Architecture](../../ARCHITECTURE.md)
