# Build environment loaders

Node wrappers that load an app's build-time environment (production over SSH, development from the local Compose instance) before the compiler starts. Used by every app's `dev`, `build` and `build:dev` scripts.

## Overview

- `with-production-env.cjs`: fetches only the selected app's env file from the configuration server over non-interactive SSH, runs the child command, never prints values or writes a local dotenv copy.
- `with-development-env.cjs`: reads the app's development env file locally and points API and Console origins at the current dev Compose instance.
- A missing SSH access, file, instance or required value stops the build. Remote or loader values override inherited app values.

```text
pnpm build ──> with-production-env.cjs ──ssh──> <ENV_DIR>/<app>.production.env ──> compiler
pnpm dev / build:dev ──> with-development-env.cjs ──> <ENV_DIR>/<app>.development.env + dev instance ──> compiler
```

## Commands

Run from `frontend/`.

| Command                             | What it does                                                               |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `pnpm build`                        | Turbo build of every workspace; each app fetches its own production env    |
| `pnpm --filter @repo/APP build`     | Production build of one app (`extension`, `mobile`, `pwa`, `console`)      |
| `pnpm build:dev`                    | Builds all four apps sequentially against the development instance         |
| `pnpm --filter @repo/APP build:dev` | Development build of one app                                               |
| `bash android.sh release`           | From `app/mobile`: signed release APK with production env                  |
| `bash android.sh release:dev`       | From `app/mobile`: standalone APK with development env and release signing |

Mobile `pnpm build` exports the Android JavaScript bundle only; it is not an APK.

## Configuration

- Production: SSH alias `prod-diid` (override with `DIROOM_PRODUCTION_ENV_HOST`), directory `DIROOM_PRODUCTION_ENV_DIR`, files `<app>.production.env`. SSH credentials and verified host keys belong to the build machine.
- Mobile signing material (keystore, signing properties, Firebase JSON as Base64) comes from the same server env; the native wrapper materializes it into private temporary files and removes them when the child exits. See [Mobile](../../app/mobile/README.md).
- Extension production definitions keep intentionally empty values even when WXT loads `.env.local`.
- Build-time variables that affect caching are listed in `frontend/turbo.json`; app build caching is disabled because remote env changes independently of the repository.
- Console links need `WXT_CONSOLE_URL` (Extension) and `EXPO_PUBLIC_CONSOLE_URL` (Mobile), including the deployed base path. There is no runtime lookup or production fallback.

### CI, Docker and fixtures

- `DIROOM_BUILD_ENV=provided` uses process environment instead of SSH (CI `check.mjs`, frontend Docker build stages, PWA browser fixture). Required inputs must still be provided; never use it to hide a production configuration failure.
- `DIROOM_DEV_ENV=provided` does the same for development loaders (CI typechecks, fixtures) without reading local instance state.
- Dockerfiles copy the loader into the build stage and keep their build args; no SSH client or production credential enters the image.

## Development

- `with-development-env.cjs` reads `<app>.development.env` from `/etc/diroom` (override the directory with `DIROOM_DEVELOPMENT_ENV_DIR`) and forwards only the app's declared inputs. `pnpm dev` and Next/WXT typechecks use it.
- Local `dev` and `build:dev` resolve endpoints from the Compose instance owned by the current Unix UID and checkout path. Create it first from the repository root:

```bash
./infrastructure/deployment/development/compose.sh up
# named instance: compose.sh --instance NAME up, then DIROOM_DEV_INSTANCE=NAME pnpm build:dev
```

- Missing instances, wrong owners and mismatched worktrees fail before compilation. The resolver reads only the endpoint projection (`compose.sh frontend-env APP`); it starts no services and exposes no credentials.
- Extension and Mobile get the instance HTTPS API origin; PWA and Console get the host-loopback backend port. `DIROOM_DEV_API_URL` and `DIROOM_DEV_CONSOLE_URL` override them. Overrides affect only the child process, never env files.
- Dev builds embed the host backend in Next rewrites, so their output runs on that development host only.
- Metro keys its transform cache by public environment values so switching instances cannot reuse a stale URL.

## Project structure

```text
tooling/build/
├── with-production-env.cjs · with-development-env.cjs   # loaders
├── pms-playwright-runtime.mjs                           # Playwright runtime resolver for PMS browser tests
└── *.test.mjs                                           # loader, Turbo env, Extension config and android release tests
```

## Testing

- `pnpm test` from `frontend/` runs `tooling/build/*.test.mjs`.

## Related

- [Frontend workspace](../../README.md) · [Mobile](../../app/mobile/README.md) · [Development runtime](../../../infrastructure/deployment/development/README.md) · [Staging](../../../infrastructure/deployment/staging/README.md) · [Production](../../../infrastructure/deployment/production/README.md)
