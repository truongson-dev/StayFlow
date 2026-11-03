# Guest PWA

Next.js progressive web app for hotel guests, opened from the stay QR code or the hotel's pre-check-in link. Reception-side check-in and check-out are not part of it.

## Overview

- Guests create service requests, chat with staff on a request, order from the minimart, send a checkout request and fill the public pre-check-in declaration.
- Interface languages are Vietnamese, English and Korean: saved choice, then phone language, then Vietnamese.
- Online only: requests and chat go to the backend through same-origin `/api`; the manifest allows installation where the browser supports it.
- A hotel on an external PMS keeps no money in StayFlow, so its guests get no Shop destination.
- Guest identity is a device-session cookie restored from `GET /api/authentication/guest-device-session`; the QR token is removed from the URL and no bearer token is used.

```text
browser ──/api──> Next proxy (PWA_API_BASE_URL) ──> backend
app/page.tsx (stay QR) · app/checkin/page.tsx (pre-check-in) ─> src/app ─> pages ─> widgets
```

## Getting started

From `frontend/`, after `pnpm install --frozen-lockfile`, with `PWA_API_BASE_URL` set (see Configuration):

```bash
pnpm dev:pwa                           # Next dev server (port 3000 unless PORT is set)
pnpm --filter @repo/pwa typecheck
pnpm --filter @repo/pwa build
pnpm --filter @repo/pwa start          # serve the production build
```

## Commands

| Script (`pnpm --filter @repo/pwa <script>`) | What it does                                       |
| ------------------------------------------- | -------------------------------------------------- |
| `dev`                                       | `next dev --webpack` with development env          |
| `build` / `build:dev`                       | Production build with production / development env |
| `start`                                     | `next start` for a finished build                  |
| `typecheck`                                 | `next typegen && tsc --noEmit`                     |
| `lint`                                      | ESLint, including the FSD boundary rules           |

## Configuration

Schema: [.env.example](.env.example). Development and type generation read the development env through `tooling/build/with-development-env.cjs`; production builds read the production env through `with-production-env.cjs`; Docker and CI set `STAYFLOW_BUILD_ENV=provided` and supply inputs explicitly ([build configuration](../../tooling/build/README.md)).

| Variable                                                | Purpose                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `PWA_API_BASE_URL`                                      | Server-only, required backend origin (credential-free, no `/api` suffix); no fallback |
| `PWA_DOCKER_API_BASE_URL`                               | Backend origin reachable inside the Compose network (build argument)                  |
| `PWA_HTTP_PORT` / `PWA_HTTPS_PORT` / `PWA_UPSTREAM_URL` | Compose settings for the Next port, the TLS proxy port and its upstream               |
| `RESERVATION_GUEST_APP_URL`                             | Backend-side public PWA origin embedded in issued guest QR links                      |
| `NEXT_PUBLIC_BASE_PATH`                                 | Deployed base path                                                                    |
| `PORT`                                                  | Listening port of `next dev` / `next start`                                           |

- Rebuild production when `PWA_API_BASE_URL` changes. The Compose development stack builds the standalone server through [the development Compose file](../../../infrastructure/deployment/development/docker-compose.yml) ([root README](../../../README.md#getting-started)).

## Project structure

```text
app/pwa/
├── app/        # Next App Router: layout.tsx, page.tsx (stay QR), checkin/page.tsx, manifest.webmanifest
├── pages/      # Next discovery stub; no endpoints (see pages/README.md)
├── src/
│   ├── app/    # bootstrap, config, providers, guest session lifecycle
│   ├── pages/  # checkin-declaration, guest-entry, guest-service, not-found
│   ├── widgets/ # guest-requests, guest-checkout, guest-minimart, guest-terms, guest-push-enrollment, checkin-declaration
│   └── shared/ # browser platform adapters (QR scan/render, multipart, storage, PWA) and guest UI messages
└── public/     # icons, guest-push-sw.js, licenses
```

## Conventions

- Follow the workspace rules in [frontend/README.md](../../README.md#conventions). `app/` is Next infrastructure; `src/app` is the FSD App layer; keep `pages/` free of endpoints so `src/pages` stays FSD-only.
- Compose existing `@di/ui` components, tokens and assets; no separate primitive library or theme. Business behavior stays in headless packages.
- All guest requests use same-origin cookies plus the `X-StayFlow-Guest` and `X-StayFlow-Guest-Stay` headers from the verified identity; unmounting or a 401/403 only cancels scopes and never revokes the device cookie. Only a confirmed leave calls `DELETE /api/authentication/guest-device-session`.
- The guest runtime is separate from the human runtime; the pre-check-in group runtime sends `X-Group-Token`, never stay Authorization.
- Pre-check-in declaration data stays in component memory until the single public submit; no personal data is written to device storage. The backend owns the arrival window, validation and rate limits.
- The request form and the minimart report the guest's moments (shown, first pick or item, back) to the service request's BPMN case through `@repo/features/guest-request-process` and the shared step client. Opening a completed request in the detail tells the task so (`@repo/features/see-task-completion`, a guest fact the backend takes once). Reporting never blocks a screen; its journal (case ids, sequence numbers, waiting steps; no guest data) lives in this tab's session storage.
- Guest request phase (waiting, assigned, completed, cancelled) is derived with `guestRequestPhase`; guest responses redact the owner staff id.
- A read that fails before any data arrived renders the shared `LoadFailedState` with a retry.
- Guest UI strings are keyed by their Vietnamese copy in `src/shared/lib/ui-messages*.ts`; keep every language in sync.
- The Next proxy body limit is 251 MB to match the backend multipart limit; shared attachment validation still decides what is allowed.

## Testing

- Unit tests are colocated and run with `pnpm test` from `frontend/`.
- Browser and live fixtures: [tooling/verification](../../tooling/verification/README.md) (`pwa-*-browser.test.mjs`, `pwa-live.test.ts`). The production-browser fixture needs a packaged backend (`mvn -f backend/pom.xml -DskipTests package`) and runs with `pnpm test:headless-live tooling/verification/pwa-live.test.ts`.

## Related

- [Frontend workspace](../../README.md) · [Routing boundary](pages/README.md) · [Build configuration](../../tooling/build/README.md)
