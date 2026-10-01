<div align="center">

# StayFlow

Hotel operations platform: check-in and checkout, housekeeping and guest requests, staff chat and push-to-talk, with every process captured as BPMN events for bottleneck analysis.

[![CI Backend](http://100.95.210.7:3000/PhucBruh/stayflow/actions/workflows/ci-backend.yaml/badge.svg?branch=develop)](http://100.95.210.7:3000/PhucBruh/stayflow/actions?workflow=ci-backend.yaml)
[![CI Frontend](http://100.95.210.7:3000/PhucBruh/stayflow/actions/workflows/ci-frontend.yaml/badge.svg?branch=develop)](http://100.95.210.7:3000/PhucBruh/stayflow/actions?workflow=ci-frontend.yaml)
![Version 0.1.17](https://img.shields.io/badge/version-0.1.17-blue)

</div>

## Features

| Application | Users | What it does |
| --- | --- | --- |
| [Receptionist extension](frontend/app/extension/README.md) | Front desk | Browser extension for check-in, checkout, reservations, cash and invoices, either on StayFlow's own PMS or next to an external PMS |
| [Staff app](frontend/app/mobile/README.md) | Housekeeping, maintenance, reception | Android and iOS app for tasks, chat, push-to-talk voice, shifts and notifications |
| [Guest PWA](frontend/app/pwa/README.md) | Guests | Opened from the check-in QR: declaration, service requests, minimart orders and chat with staff |
| [Console](frontend/app/console/README.md) | Owner, Agency, Admin | Web console for hotels, staff, pricing, finance, reports, subscriptions and support, plus the public landing page |
| DiFlow process capture | Owners, managers | Check-in, checkout, guest service and internal work are recorded as BPMN events and sent to DiFlow, which finds bottlenecks |

## Architecture

```text
 Extension   Staff app   Guest PWA   Console
     \           |           |         /
      +----------+-----------+--------+        REST (/api)
                         |
        +----------------v-----------------+
        |  Backend (one Spring Boot app)   |
        |  bounded contexts, each with     |
        |  domain / application / adapters |
        +----+-----------+-------+----+----+
             |           |       |    |
        PostgreSQL     DiFlow   FCM  LiveKit
        (Flyway)       (BPMN)  (push) (voice)
```

- The backend is one deployable of independent bounded contexts; contexts talk through public use-case ports, never through each other's tables. See [ARCHITECTURE.md](ARCHITECTURE.md).
- Frontends share headless packages organised by Feature-Sliced Design and one UI library, `@di/ui`. See [frontend/README.md](frontend/README.md).
- Production serves the backend blue/green behind nginx; see [infrastructure/deployment](infrastructure/deployment/README.md).

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Kotlin 2.4, Java 21, Spring Boot 4, Maven, JPA, Flyway |
| Database | PostgreSQL |
| Web | TypeScript, React, Next.js (PWA, Console), WXT (extension) |
| Mobile | Expo, React Native, native Android and iOS modules |
| UI | Tamagui (`@di/ui`) |
| Integrations | DiFlow (BPMN), Firebase Cloud Messaging, LiveKit, MISA e-invoice, SMTP |
| Tooling | pnpm and Turborepo workspace, Vitest, Playwright, Gitea Actions |

## Getting started

Prerequisites: Java 21, the Node and pnpm versions pinned in [frontend/package.json](frontend/package.json), Docker with Compose.

```sh
# Backend: build and run the tests
./backend/mvnw -f backend/pom.xml verify

# Frontend: install, then lint, typecheck, test, build
cd frontend
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test && pnpm build

# Full local stack in an isolated per-worktree instance
./infrastructure/deployment/development/compose.sh --instance mine up --build --wait
./infrastructure/deployment/development/compose.sh --instance mine urls
```

Backend PostgreSQL integration tests need a disposable database; see the [backend README](backend/README.md#testing). Frontend `pnpm build` and Android release builds read per-app env from the production host; see [build configuration](frontend/tooling/build/README.md). The development instance lifecycle is in the [development guide](infrastructure/deployment/development/README.md).

## Repository structure

```text
repo/
├── backend/                 # Kotlin / Spring Boot backend, one package per bounded context
│   ├── src/main/kotlin/com/diid/stayflow/
│   ├── src/main/resources/  # config, Flyway migrations (db/migration), dev seed (db/seeds), i18n
│   └── ci/                  # backend CI scripts: planning, tests, migration policy, evidence
├── frontend/
│   ├── app/                 # extension, mobile, pwa, console
│   ├── packages/            # shared, entities, features, ui (@di/ui)
│   └── tooling/             # ESLint boundaries, contracts, CI, live verification
├── infrastructure/
│   ├── ci/                  # runner patch, CI images, Waydroid device host
│   └── deployment/          # development, staging, production, distribution
├── .github/                 # Gitea Actions workflows and CI guide
├── .githooks/               # pre-commit checks
├── ARCHITECTURE.md          # backend ownership and dependency rules
└── VERSION_MATRIX.md        # what each release changes per component
```

## Documentation

| Document | Covers |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Context ownership, cross-context contracts, transactions |
| [backend/README.md](backend/README.md) | Running, testing and conventions of the backend |
| [frontend/README.md](frontend/README.md) | FSD layout, shared UI and verification |
| [.github/README.md](.github/README.md) | CI, merge gates and release flow |
| [infrastructure/deployment/README.md](infrastructure/deployment/README.md) | Development, staging, production and store distribution |
| [VERSION_MATRIX.md](VERSION_MATRIX.md) | What the current release changes per component and binary |

## Contributing

- Branch flow: feature branch from `develop`, PR into `develop`, then `develop` is cut into `release/vX.Y.Z` (release candidates are staged and sealed there) and merged into `main`, which only delivers. Details in the [CI guide](.github/README.md#branch-flow).
- Work in a git worktree per task and run the dev stack through `compose.sh`, one instance per worktree.
- Enable the hooks once per clone: `git config core.hooksPath .githooks` (the pre-commit hook runs ktlint, Prettier and ESLint on staged files).
- Every PR must pass the two merge gates, `CI Backend / Backend merge gate` and `CI Frontend / Frontend merge gate`. A newer base commit means update the PR and pass again.
- Follow the folder conventions before changing code: [backend](backend/README.md#conventions), [frontend](frontend/README.md), [ARCHITECTURE.md](ARCHITECTURE.md).
- Never commit secrets or `.env` files; Gitleaks and Semgrep block every finding.
