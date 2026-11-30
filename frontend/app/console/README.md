# Console

Next.js desktop web application for Owner, Agency and Admin accounts: hotel setup, bookings, finance, inventory, reports, process monitoring, support, plans and platform administration. It also serves the public StayFlow website under `/landing-page`.

## Overview

- One login identity (email + password + six-digit email OTP) may hold Owner, Staff and Agency roles; Admin is a separate account. `/me` determines navigation and permissions.
- Owner works inside a selected hotel; Agency manages its hotel customers and support; Admin manages Agencies and the platform.
- Composition: `app/` (Next App Router files that delegate) → `src/app` (FSD App layer: bootstrap, providers, routing) → `src/pages` → `src/widgets` → shared packages and `@di/ui`.
- The public website lives in landing-prefixed slices (`src/pages/landing-*`, `src/widgets/landing-*`, `src/shared/landing-*`) served through a Pages Router entry in `pages/`.

```text
app/ (App Router)  ─┐
pages/ (public site)├─> src/app ─> src/pages/<slice> ─> src/widgets ─> @repo/* + @di/ui
proxy.ts            ┘   (bootstrap, providers, session, hotel selection)
```

## Getting started

From `frontend/`, after `pnpm install --frozen-lockfile`:

```bash
pnpm dev:console                         # next dev --webpack on port 3010
pnpm --filter @repo/console typecheck    # next typegen + tsc --noEmit
pnpm --filter @repo/console build        # production build
```

The browser calls same-origin `/api`; Next rewrites it to `CONSOLE_API_BASE_URL`.

## Commands

Run from `frontend/` with `pnpm --filter @repo/console <script>`.

| Script                | What it does                                                                           |
| --------------------- | -------------------------------------------------------------------------------------- |
| `dev`                 | `next dev --webpack --port 3010` with development env                                  |
| `build` / `build:dev` | Production build with production / development env                                     |
| `start`               | `next start` for a finished build                                                      |
| `typecheck` / `lint`  | `next typegen && tsc --noEmit` / ESLint                                                |
| `test:policy-browser` | Browser check of the landing policy pages (`tooling/landing/check-policy-browser.mjs`) |
| `brochure:check`      | Static check of the brochure manifest and assets                                       |
| `brochure:pdf`        | Export the brochure PDFs (explicit authoring action)                                   |
| `generate-store-qr`   | Generate the store-download QR code                                                    |

## Configuration

Schema: [.env.example](.env.example). Development/type generation reads the development env through `tooling/build/with-development-env.cjs`; production builds read the production env through `with-production-env.cjs`; Docker and CI set `STAYFLOW_BUILD_ENV=provided` and pass inputs explicitly. See [build configuration](../../tooling/build/README.md).

| Variable                      | Purpose                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `CONSOLE_API_BASE_URL`        | Backend origin that Next proxies `/api` to (server-side)                        |
| `CONSOLE_DOCKER_API_BASE_URL` | Backend origin used when the Console is built inside Docker Compose             |
| `NEXT_PUBLIC_BASE_PATH`       | Deployed base path (`basePath` in `next.config.ts`); empty in development       |
| `RECAPTCHA_SITE_KEY`          | Runtime-only public reCAPTCHA key for the landing trial form; never a build arg |

## Project structure

```text
app/console/
├── app/          # Next App Router: layout, [[...screen]], client-release, not-found
├── pages/        # Pages Router entries for the public landing only
├── proxy.ts      # Next proxy
├── src/
│   ├── app/      # bootstrap, config, providers, landing app composition
│   ├── pages/    # screen slices (owner-*, hotel-*, provider-*, subscriptions, landing-*, ...)
│   ├── widgets/  # UI blocks
│   └── shared/   # lib, platform adapters, ui, landing-* content/routing/styles
├── public/       # icon and landing-page static assets
└── Dockerfile
```

## Conventions

- Follow the workspace rules in [frontend/README.md](../../README.md#conventions). Framework files in `app/` and `pages/` only delegate to `src/app`.
- Console composes shared desktop controls from `@di/ui/desktop.web`; the provider mounts `DesktopPresentation`. Do not restyle shared components from an app stylesheet; local CSS keeps page layout and uses shared semantic colors.
- Hotel-scoped screens remount when the hotel changes; drafts and proofs of the previous hotel must not carry over.
- Hotel record routes (`/hotel/bookings/{id}`, `/hotel/reservations/{id}`) validate the `accommodationId` scope before mounting: Staff must match their session hotel, Owners must pick from their authorized hotels.
- External-PMS hotels keep no money in StayFlow; the dashboard and navigation hide money screens through the hotel workspace `nativePms` flag.
- The Owner assistant, plan gate and subscriptions screens are driven by the Access/Subscription entities; do not infer plan state from errors or empty permission lists.
- Unknown URLs use the shared `NotFoundPage`; an existing but unauthorized screen redirects.
- The landing is public: no inline executable scripts, no new third-party origins (CSP), and `RECAPTCHA_SITE_KEY` only at runtime.
- Never put credentials in routes, collection caches or logs.

## Testing

- Unit tests are colocated and run with `pnpm test` from `frontend/`.
- Browser component tests live in [tooling/verification](../../tooling/verification/README.md) (`*console*-browser.test.mjs`, `console-support.mjs`) and run in CI component lanes; flows that write data need an explicitly provisioned disposable backend.
- The Console image asset gate (`tooling/ci/console_asset_check.py`) checks packaged landing assets in CI.

## Related

- [Frontend workspace](../../README.md) · [Build configuration](../../tooling/build/README.md)
