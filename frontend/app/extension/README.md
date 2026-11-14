# Receptionist Extension

WXT/React Chrome extension (Manifest V3) used by hotel reception staff at the desk: arrivals, stays, tasks, checkout progress, staff and notifications.

## Overview

- The action opens the side panel. `auth-window` is a secondary standalone entrypoint and registers no popup action.
- Operations only: money (payments, refunds, folio adjustment, receivables) is managed in Console, not here.
- Every hotel, whatever its PMS mode, gets the same native StayFlow screens; visibility depends only on permissions.
- External PMS synchronization runs from the extension through [sync-pms](../../packages/features/sync-pms/README.md).

```text
entrypoints/ (WXT)  ──>  src/app/bootstrap  ──>  pages/*  ──>  widgets/*  ──>  @repo/* + @di/ui
 sidepanel · auth-window · notification-audio     (authentication-app, operations-app)
 background: src/app/background
```

## Getting started

From `frontend/`, after `pnpm install --frozen-lockfile`:

```bash
pnpm dev:extension                      # HMR server, output .output/chrome-mv3-dev
pnpm --filter @repo/extension build:dev # standalone bundle against the development API
```

Load `.output/chrome-mv3-dev-bundle/` (or `.output/chrome-mv3/` for a production build) in Chrome with **Load unpacked**. WXT's browser launcher is disabled, so Chrome is always opened manually.

## Commands

Run from `app/extension` (or with `pnpm --filter @repo/extension <script>` from `frontend/`).

| Command          | What it does                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `pnpm dev`       | WXT dev server with development env; output `.output/chrome-mv3-dev`                        |
| `pnpm build`     | Production build with production env; output `.output/chrome-mv3`                           |
| `pnpm build:dev` | Optimized bundle with development env and endpoints; output `.output/chrome-mv3-dev-bundle` |
| `pnpm typecheck` | `wxt prepare` then `tsc --noEmit`                                                           |
| `pnpm lint`      | ESLint, including the FSD boundary rules                                                    |

## Configuration

Public build-time settings, never secrets. Names and schema: [.env.example](.env.example).

| Variable                                          | Purpose                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------ |
| `WXT_API_BASE_URL`                                | REST, SSE and upload API origin; also generates Chrome host permissions  |
| `WXT_CONSOLE_URL`                                 | Console base URL including its deployed base path; required, no fallback |
| `WXT_ACCOMMODATION_ID` / `WXT_ACCOMMODATION_NAME` | Hotel scope and label for build-configured workspaces                    |
| `WXT_DEV_SERVER_HOST` / `WXT_DEV_SERVER_PORT`     | Dev server listener                                                      |
| `WXT_DEV_SERVER_ORIGIN`                           | Client-facing dev origin (HTTP localhost or 127.0.0.1 only for MV3)      |

- `pnpm dev` and `pnpm build:dev` load development env through `tooling/build/with-development-env.cjs`; `pnpm build` loads production env through `tooling/build/with-production-env.cjs`. A missing required value stops the build. See [build configuration](../../tooling/build/README.md).
- Host permissions are derived from the API origin ([src/app/config/host-permissions.ts](src/app/config/host-permissions.ts)).

## Project structure

```text
app/extension/
├── entrypoints/          # WXT: sidepanel, auth-window, notification-audio (framework only)
├── src/
│   ├── app/              # bootstrap, config, providers, background worker
│   ├── pages/            # screen slices (authentication, check-in, dispatch, stay-detail, ...)
│   ├── widgets/          # UI blocks (operations-shell, auth-shell, channel-chat, ...)
│   └── shared/platform/  # browser adapters (storage, files, notifications, PMS agent)
├── public/
└── wxt.config.ts
```

## Conventions

- Follow the workspace rules in [frontend/README.md](../../README.md#conventions): FSD direction, public APIs only, one `@di/ui`, no business rules in pages or widgets.
- Entrypoints do framework work only; screens live in `src/pages`, composition in `src/app/bootstrap`.
- Widgets are added only for a real UX responsibility, exposed through `index.ts`, and never import pages, app wiring or other widget slices. No placeholder slices.
- Layout is normal-flow flex/grid; no positioned layout.
- The duty clock in the navigation rail is the only start/end-shift entry; room actions and internal-task creation open shared `ContentDialog` flows over the mounted page.
- Reception uses the Console desktop presentation (`createDesktopUIConfig`, `DesktopPresentation`) and shared `@di/ui` controls.
- Checkout progress is a read-only page of server milestones; there are no financial mutations in the extension.
- Session persistence uses `chrome.storage.local` restricted to trusted contexts, never browser sync; credentials, OTPs and challenges are never persisted.
- Notification worker code imports only the asset-only entrypoint `@di/ui/assets`.

## Testing

- Unit tests are colocated (`*.test.ts`) and run with `pnpm test` from `frontend/`.
- Browser tests that load the built extension live in [tooling/verification](../../tooling/verification/README.md) (`*extension-browser.test.mjs`) and run in CI component lanes.
- Real backend sign-in and sequential Playwright walkthroughs need a disposable backend fixture; they are opt-in.

## Related

- [Frontend workspace](../../README.md) · [Mobile](../mobile/README.md) · [Console](../console/README.md)
- [UI library](../../packages/ui/README.md) · [Build configuration](../../tooling/build/README.md)
