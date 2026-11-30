# StayFlow Frontend

pnpm workspace with the StayFlow client applications (Extension, Mobile, PWA, Console) and the headless business packages and shared UI library they are built from.

## Overview

- `app/extension`: WXT/React Chrome extension for the receptionist desk.
- `app/mobile`: Expo/React Native Android staff app (Android is the primary target).
- `app/pwa`: Next.js guest service PWA, opened from the stay QR code.
- `app/console`: Next.js Owner/Agency/Admin console, which also serves the public website under landing-prefixed slices.
- `packages/shared`, `packages/entities`, `packages/features`: headless business code (no UI, no platform SDKs).
- `packages/ui`: `@di/ui`, the one shared Tamagui library for web and native.
- `tooling/`: ESLint boundary rules, contract generator, CI scripts, live verification, landing authoring scripts.

```text
app/*  ──>  pages  ──>  widgets  ──>  features  ──>  entities  ──>  shared
 (src/app)  (src/pages) (src/widgets) (packages)     (packages)    (packages)
                        @di/ui is a sibling presentation package used by app/pages/widgets
```

## Getting started

Requires Node `>=22.13.0` and pnpm `11.25.0` (see [package.json](package.json)). Run commands from `frontend/`.

```bash
pnpm install --frozen-lockfile   # never modify the lockfile to work around drift
pnpm dev:extension               # WXT dev host
pnpm dev:mobile                  # Expo dev server
pnpm dev:pwa                     # Next.js guest PWA
pnpm dev:console                 # Next.js console
```

Each app needs its own environment; see its README ([Extension](app/extension/README.md), [Mobile](app/mobile/README.md), [PWA](app/pwa/README.md), [Console](app/console/README.md)) and [build configuration](tooling/build/README.md).

## Commands

| Command                               | What it does                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------ |
| `pnpm lint`                           | ESLint plus architecture boundaries for apps, packages and tooling             |
| `pnpm typecheck`                      | Contract check, `turbo run typecheck`, then typecheck of live-test code        |
| `pnpm test`                           | Vitest (`*.test.{ts,tsx,mjs}` in app sources, `packages/**`, `tooling/**`)     |
| `pnpm build`                          | `turbo run build` for every workspace (fetches production env, see build docs) |
| `pnpm build:dev`                      | `build:dev` of every workspace that defines it                                 |
| `pnpm contracts:generate` / `:check`  | Regenerate / verify the reviewed OpenAPI subsets (`api:generate`, `api:check`) |
| `pnpm stayflow-rag:generate` / `:check` | Regenerate / verify the StayFlow RAG output (`tooling/stayflow-rag`)               |
| `pnpm test:auth-live`                 | Live auth tests against a separately provisioned backend (opt-in)              |
| `pnpm test:headless-live`             | Live tests against a disposable PostgreSQL/Mailpit/LiveKit fixture (opt-in)    |
| `pnpm typecheck:auth-live`            | Typecheck the live verification code without a backend                         |

- Lint and typecheck do not prove business correctness; skipped live tests are not live verification.
- An Expo export (`app/mobile/dist`) is a JavaScript bundle check, not an APK/AAB or a device run.
- CI runs these checks per component; see [CI tooling](tooling/ci/README.md) and the [verification guide](tooling/verification/README.md).

## Project structure

```text
frontend/
├── app/
│   ├── extension/   # WXT: entrypoints/ (framework) + src/{app,pages,widgets,shared}
│   ├── mobile/      # Expo: app/ (Router files) + src/{app,pages,widgets,shared}
│   ├── pwa/         # Next: app/ (Router) + pages/ (discovery stub) + src/{app,pages,widgets,shared}
│   └── console/     # Next: app/ (Router) + pages/ (public site) + src/{app,pages,widgets,shared}
├── packages/
│   ├── shared/      # @repo/shared: api, config, i18n, lib, platform (segments at package root)
│   ├── entities/    # @repo/entities/<slice>: schemas, read APIs, query keys
│   ├── features/    # @repo/features/<slice>: user actions, mutations, workflows
│   └── ui/          # @di/ui: src/ (components, config, provider, assets)
├── tooling/         # eslint, contracts, build, ci, verification, landing, stayflow-rag, assets
├── eslint.config.mjs · vitest.config.ts · tsconfig.base.json · turbo.json · pnpm-workspace.yaml
```

- Framework folders are infrastructure: `app/` of Mobile, PWA and Console is the router, while `src/app` is the FSD App layer. Keep router and WXT entrypoint files thin and keep screens out of them.
- `pwa/pages` and `console/pages` hold Next Pages Router entries only; `src/pages` is exclusively for FSD slices.
- The three business packages place slices directly at the package root (only `ui` uses `src/`); each group is one package with many public subpaths.

## Conventions

### Layers and ownership

- Dependency direction: app → pages → widgets → features → entities → shared. A layer may import any lower layer directly.
- App (`src/app`): bootstrap, config, providers, lifecycle, coordination of sibling features.
- Pages (`src/pages/<slice>`): screen composition with injected dependencies. Widgets (`src/widgets/<slice>`): large UX blocks.
- Features (`packages/features`): user actions, validation, mutations, invalidation. Entities (`packages/entities`): stable concepts, schemas, read APIs, query keys. Shared: HTTP, config, ports, technical helpers.
- Platform adapters live in each app's `src/shared/platform`; ports are declared in `packages/shared/platform`.
- Pages and widgets contain no business rules and define no endpoints. Do not duplicate shared features or entities per app; an app-local one needs a real platform reason.
- Sibling slices (entity/entity, feature/feature, page/page, widget/widget) never import each other; a higher layer coordinates them with IDs, dependencies or callbacks. Apps never import each other.
- Create slices and segments (`api`, `model`, `lib`, `ui`) only when they contain code. Do not add layers to mirror the backend.

### Imports and aliases

- Import through a slice's `index.ts` and the package `exports`; never deep-import (`@repo/entities/x/model/...`, `@di/ui/src/...`). Relative imports inside one slice are fine.
- Aliases: `@/*` is `src/*` (Extension, Mobile, PWA, Console); the Extension also has the WXT `~/*`, `@@/*`, `~~/*`. Do not add aliases to bypass boundaries.
- A new business slice must be exported in its group package's `exports` and declared as a `workspace:*` dependency where used.
- Boundaries are enforced by [tooling/eslint](tooling/eslint/boundaries.mjs): imports and re-exports, literal dynamic imports, import types, relative paths and aliases; business → UI/platform, UI → business/app, apps → `tamagui`, and source outside FSD layers are errors.
- [tooling/eslint/config.mjs](tooling/eslint/config.mjs) forbids platform globals (`window`, `chrome`, `localStorage`, ...) and `process.env` in shared business code; environment is normalized at the app boundary.
- Never use `eslint-disable` to bypass the architecture.

### Shared UI (`@di/ui`)

- There is one Tamagui library, `@di/ui`. Do not create per-app component libraries, local themes or primitives, and do not import `tamagui` in apps.
- Public entrypoints are the `exports` of [packages/ui/package.json](packages/ui/package.json) (for example `@di/ui`, `@di/ui/config`, `@di/ui/assets`, `.web`/`.native` variants). Add new entrypoints there only.
- Reusable presentation without business behavior belongs in `@di/ui`; blocks with business meaning belong in widgets.
- Headless packages never import `@di/ui`, Tamagui or platform SDKs; `@di/ui` never imports business packages or apps.
- Layout uses auto layout (stacks, flex, gap). Avoid `position: absolute`; use it only where an overlay genuinely needs it.
- Details and component rules: [packages/ui/README.md](packages/ui/README.md).

### Code style

- `kebab-case` for business files and directories; `PascalCase` for components and types; `camelCase` for functions; `useX` for hooks. Keep framework names (`_layout.tsx`, `index.tsx`, platform suffixes).
- `.tsx` for JSX, `.ts` for logic. Use `import type` for type-only imports. Strict TypeScript includes `noUncheckedIndexedAccess`, `noImplicitOverride` and `verbatimModuleSyntax`.
- Tests are colocated as `*.test.ts(x)`; tooling tests use `*.test.mjs` or `*.test.ts`. Formatting is Prettier ([.prettierrc.json](.prettierrc.json)).
- Copy shown by more than one app has one source in the owning entity (`entities/task/lib/task-copy.ts`, `entities/staff/lib/activity-copy.ts`, `entities/support/lib/support-copy.ts`, `entities/booking/lib/booking-copy.ts`, `entities/booking/model/tape-status.ts`). Apps translate it with their own catalog; do not keep a per-app copy.
- Dates shown to people use `formatZonedDate` / `formatZonedTimeDate` and the other formatters in `packages/shared/lib/business-date.ts`, in the hotel's time zone. Never use a bare `toLocaleString`.

### State, contracts and errors

- Server data lives in TanStack Query (query factories and keys in entities, mutations and invalidation in features). Local presentation state stays in components. Session and workflow state use scoped Zustand stores created per runtime; never copy query results or permissions into Zustand.
- Query keys carry the session scope and resource ids, never tokens. Invalidate only the affected data.
- Contracts come from the Kotlin backend, not from guesses: do not invent enums, roles, statuses, fields or endpoints. Zod validates runtime JSON; do not edit `generated-contract.ts` by hand. When the backend changes, review the affected owner schemas and subsets, then run `pnpm contracts:generate` and `pnpm contracts:check` ([contract tooling](tooling/contracts/README.md)).
- `@repo/shared/api` owns transport, `ApiError` and the `ApiErrorCode` catalog. Compare codes with `apiErrorCode()` / `isApiErrorCode()`; ESLint rejects a raw `x.code === 'SOME_CODE'`. Use `unwrapApiResult` so a failed request never becomes cached data.
- Business POST mutations are never retried automatically. Pass the query `AbortSignal`.
- Each app sends its `ClientTelemetry` identity (`X-StayFlow-Client`) on every backend request; never put messages, stacks or URLs in client-error reports.
- Never log or commit credentials, tokens or fixture secrets.

### Forms and feedback

- Form validation is shown inline at the field after the first submit attempt, with focus on the first invalid field; no summary box and no toast. Enforced by the `architecture/form-actions` ESLint rule.
- Never disable an action because its input is invalid. A button may be disabled only for an in-flight request, an unchanged draft, workflow state, limits, loading data or missing permission.
- Transient errors and confirmations use the shared toast; persistent states (loading, empty, failed load) stay in the owning screen.

## Configuration

- App config is read only in each app's `src/app/config`, which passes `AppConfig` into shared code. Public client settings only; no secrets in bundles.
- Variable names per app are in `app/<app>/.env.example` and the app READMEs; the loaders `tooling/build/with-development-env.cjs` and `with-production-env.cjs` are described in [build configuration](tooling/build/README.md).
- `turbo.json` lists the environment variables that affect task caching; add new build-time variables there.

## Adding code

1. Identify the owner: entities read data, features implement actions, widgets assemble UI blocks, pages compose screens.
2. Put shared business code in `packages/`, reusable non-business UI in `@di/ui`, SDK adapters in the app's `shared/platform`.
3. Export through `index.ts` and the package `exports`; wire dependencies in the App layer and pass lower-layer contracts to pages and widgets.
4. Add tests for behavior and boundary risk; run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.

Pre-PR checklist:

- Correct layer and owner; no sibling coupling, upward imports, cross-app imports or duplicated shared code.
- UI comes from `@di/ui`; no business rules in pages or widgets.
- Complete public exports and dependencies; no empty ceremonial directories.
- Correct contracts, auth scope, cancellation and disposal, and targeted invalidation.
- Report real check results; do not present an Expo export as a device run or skipped tests as live passes.

## Related

- [Extension](app/extension/README.md) · [Mobile](app/mobile/README.md) · [PWA](app/pwa/README.md) · [Console](app/console/README.md)
- [UI library](packages/ui/README.md) · [Build configuration](tooling/build/README.md) · [CI tooling](tooling/ci/README.md)
- [Contract tooling](tooling/contracts/README.md) · [Live verification](tooling/verification/README.md)
- [Repository architecture](../README.md#architecture)
