# StayFlow backend

Kotlin / Spring Boot REST backend for StayFlow: one deployable made of independent bounded contexts (authentication, booking, task, communication, billing and more). Used by the extension, staff app, guest PWA and Console in [`../frontend`](../frontend/README.md).

## Overview

- Java 21, Kotlin, Spring Boot, Maven (wrapper pinned), JPA, PostgreSQL, Flyway.
- One package per bounded context under `src/main/kotlin/com/diid/stayflow`; the list and what each owns is in [ARCHITECTURE.md](../ARCHITECTURE.md#domain-ownership).
- Contexts talk only through public inbound use-case ports (see Conventions); REST is the outer boundary.
- Production runs two backend colors (blue/green) on one PostgreSQL; this shapes the migration and scheduler rules below.

```text
 HTTP --> adapter/inbound/web --> application/port/inbound --> application/service --> domain
                                                                       |
                         adapter/outbound/{persistence,crosscontext,...} <-- application/port/outbound
```

## Getting started

Prerequisites: Java 21 and a PostgreSQL database. From the repository root:

```sh
export SPRING_DATASOURCE_URL=... SPRING_DATASOURCE_USERNAME=... SPRING_DATASOURCE_PASSWORD=...
./backend/mvnw -o -f backend/pom.xml spring-boot:run
```

`-o` uses cached Maven dependencies. Flyway applies the SQL migrations at startup and Hibernate then validates the mappings. For a complete local stack (database, Mailpit, LiveKit, backend and frontends) use the [development instance helper](../infrastructure/deployment/development/README.md) instead.

## Commands

| Command | What it does |
| --- | --- |
| `./backend/mvnw -f backend/pom.xml verify` | Compile, run the tests that can run locally, package |
| `./backend/mvnw -o -f backend/pom.xml clean test-compile` | Clean compile of main and test code (avoids a stale `target/`) |
| `python3 ci/test.py small` (from `backend/`) | Domain, component and architecture tests, no PostgreSQL |
| `python3 ci/test.py integration [--shard 1/3]` | PostgreSQL integration tests (needs the test database variables) |
| `python3 ci/test.py migration` | Migration chain and upgrade tests |
| `python3 backend/ci/migrations.py check` | Expand-only migration policy check, no database |
| `ktlint 'src/**/*.kt'` (from `backend/`) | Kotlin lint, same as CI |

## Configuration

Spring reads the process environment. Keys are declared in `src/main/resources/*.properties` (`application.properties` plus one file per context, each mapping its keys to the variables below); [`.env.example`](.env.example) lists the common ones with no values.

- Database: `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`.
- Keys, each at least 32 random bytes in base64: `AUTHENTICATION_ACCESS_KEY`, `RESERVATION_GUEST_ACCESS_KEY`, `AUTHENTICATION_SECRET_PEPPER`.
- URLs the backend links to: `RESERVATION_GUEST_APP_URL` (guest QR links and the guest device cookie origin, read by Booking and Authentication through their own keys), `SUPPORT_CONSOLE_URL`, `SUPPORT_ADMIN_CONSOLE_URL`.
- Mail: `SPRING_MAIL_*`, `AUTHENTICATION_EMAIL_FROM`. Other providers (FCM, LiveKit, DiFlow, MISA, OpenRouter, reCAPTCHA) are configured by their own keys in the same files.
- `MANAGEMENT_SERVER_PORT` (default 8081): private management port, see Conventions.
- `ADMIN_EDGE_SECRET` (at least 32 characters) and `ADMIN_NETWORK_ENFORCED` (`true` or `false`): Admin accounts work only behind the private admin network.
- `STAYFLOW_DEPLOYMENT_ENVIRONMENT`: read from the OS environment only; names production, development or staging.
- `STAYFLOW_DEV_CLOCK_OFFSET`: development and staging only; starts the application clock behind wall time. Production rejects it.
- Development Compose reads central `/etc/stayflow/*.development.env` plus an untracked worktree-local `.env.dev` (template: root `.env.example`).

Never commit values, and never reuse a review or demo credential outside its dedicated demo hotel.

## Project structure

```text
src/main/kotlin/com/diid/stayflow/
├── <context>/
│   ├── domain/                       # aggregates, value objects, policies; plain Kotlin
│   │   └── port/outbound/            # repository contracts owned by the domain
│   ├── application/
│   │   ├── port/inbound/             # public use-case interfaces
│   │   ├── port/outbound/            # contracts for what services need (cross-context, transactions)
│   │   ├── service/                  # use-case implementations
│   │   └── command|query|result/
│   ├── adapter/inbound/web|scheduling/
│   ├── adapter/outbound/
│   │   ├── crosscontext/             # calls another context's inbound port
│   │   ├── persistence/ (+ entity/)  # JPA repositories and entities
│   │   └── <kind>/                   # email, security, push, realtime, voice, misa, diflow, ...
│   └── infrastructure/config/        # context-local Spring wiring
└── shared/
    ├── bootstrap/config/             # composition root, global security, fallback error handler
    └── infrastructure/               # technical mechanisms only (mail, metrics, openrouter); no business model
src/main/resources/   # *.properties, i18n/messages_{vi,en,ko}.properties, db/migration, db/seeds
src/test/             # tests per context, architecture/ for the rule tests
ci/                   # backend CI scripts, see ci/README.md
```

## Conventions

### Architecture

- `domain` and `application` are plain Kotlin: no Spring, JPA or HTTP types. `ArchitectureTest` enforces this, inward dependencies and cross-context boundaries.
- Cross-context call: A's service depends on A's outbound port; the adapter in `A/adapter/outbound/crosscontext` implements it and calls B's inbound port, mapping the result to A's types. A's domain and services never import B; adapters never touch B's repositories, entities or services.
- Controllers call inbound ports only. DTOs and mappers stay in the web adapter.
- `shared/` holds composition and technical mechanisms only. Jobs that wait on an external system run on a scheduler owned by their context's `infrastructure/config`; `shared/bootstrap/config` owns the only `@EnableScheduling`.
- Ownership of data and rules per context: [ARCHITECTURE.md](../ARCHITECTURE.md).

### Database migrations

- Files are `src/main/resources/db/migration/V<x_y_z>__snake_case_name.sql` with three numeric parts; versions are unique and independent of the application version. `MigrationVersionTest` checks names and pins released files by checksum.
- Never edit a released migration; a migration that reached staging in any release candidate is frozen too. The next change is a new file. Do not repair checksums.
- Migrations are expand-only because the previous color keeps running against the migrated schema. `backend/ci/migrations.py check` blocks `DROP`, `RENAME`, `ALTER COLUMN ... TYPE`, `SET NOT NULL`, `ADD COLUMN ... NOT NULL` without default, `TRUNCATE` and `EXECUTE`, and warns on bulk updates and plain `CREATE INDEX`.
- Published files are frozen in `backend/ci/migration-baseline.json`; the release PR adds them with `python3 backend/ci/migrations.py freeze`.
- Shrinking the schema is a separate later release: a `V*__contract_*.sql` file plus an entry in `backend/ci/contract-allowlist.json`, only for objects an earlier release stopped using.
- The development seed lives in `db/seeds/V<x_y_z>__seed_dev_test_data.sql` and carries the application version (checked by `MigrationVersionTest`). It is never a production migration.
- Extend `DatabaseScriptsPostgresTest` when the schema changes.

### API errors and localization

- Errors use the envelope `{ "code", "params", "message" }`: stable `code`, flat `params` of strings, numbers or booleans (omitted when empty), and an English `message` for logs only. Clients translate the code.
- Generic codes follow `<CTX>_INVALID_INPUT` 400, `_UNAUTHENTICATED` 401, `_FORBIDDEN` 403, `_NOT_FOUND` 404, `_CONFLICT` 409, `_UNAVAILABLE` 503; `params.field` names a rejected field. Communication and Notification keep RFC 9457 ProblemDetail and add the same properties.
- Failures no context handler owns are answered by `ApiFallbackExceptionHandler` in `shared/bootstrap/config`.
- Authentication keeps uniform messages so failures never reveal which credential or account state failed.
- Only push notification text and the OTP email are localized (`vi`, `en`, `ko` from `Accept-Language`, default `vi`) from `src/main/resources/i18n`. Stored database text is never translated.

### Runtime contract for blue/green

- Readiness is `GET /actuator/health/readiness` on the management port, including the database check; the application port has no health endpoint. Prometheus metrics are served on the same private port and are never routed by nginx.
- Metric tags never hold a user id, email or name. In-memory gauges reset on restart; aggregate them with `max by(color)` across colors.
- Every `@Scheduled` job must be safe on two instances at once (claim work with a conditional update or `FOR UPDATE SKIP LOCKED`). `ScheduledJobSafetyTest` keeps a registry and fails until a new job is registered with its reason.
- The mobile client sends no body as a single `0x00` byte: optional mobile POST input goes in a query parameter, not `@RequestBody(required = false)`.

## Testing

```sh
./backend/mvnw -o -f backend/pom.xml clean test
```

- PostgreSQL suites run only when `AUTH_TEST_DATABASE_URL`, `AUTH_TEST_DATABASE_USERNAME` and `AUTH_TEST_DATABASE_PASSWORD` point at a disposable database; fixtures truncate tables. Without them those suites are skipped locally, while CI rejects skipped required tests.
- An untagged test class is `small` (no database, no Spring context); `ci/portfolio.py` enforces this and rejects an untagged class that starts a Spring context (`@SpringBootTest`, `@WebMvcTest`, `@DataJpaTest`, `@JdbcTest`, ...) or reads the test database. Add `@Tag("architecture")` to rule tests (still `small`), `@Tag("integration")` to Spring-context and PostgreSQL tests, `@Tag("migration")` to migration tests; `live` and `performance` stay outside required CI.
- `src/test/resources/task-media` fixtures are required inputs and belong in source control.
- CI runs ktlint, the tiers above in parallel against PostgreSQL 16, Gitleaks, Semgrep and Trivy. See [backend CI](ci/README.md).

## Related

- [ARCHITECTURE.md](../ARCHITECTURE.md): context ownership and cross-context contracts.
- [Backend CI](ci/README.md) and the [CI guide](../.github/README.md).
- [Development instances](../infrastructure/deployment/development/README.md), [production](../infrastructure/deployment/production/README.md).
- [Frontend](../frontend/README.md).
