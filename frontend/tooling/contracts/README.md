# Contract tooling

Generates TypeScript types for the Session, Access and Sign-in transport from reviewed OpenAPI subsets. Used by frontend contributors whenever the Kotlin backend changes one of those contracts.

## Overview

- The `*.openapi.json` files are subsets reviewed against the backend source, not exports from the server. They carry only DTO schemas; `paths` is empty on purpose and is not an API description.
- `generate.mjs` runs `openapi-typescript` (pinned in `frontend/package.json`) and writes `model/generated-contract.ts` next to each owner:

| Subset                 | Generated into                                          |
| ---------------------- | ------------------------------------------------------- |
| `session.openapi.json` | `packages/entities/session/model/generated-contract.ts` |
| `access.openapi.json`  | `packages/entities/access/model/generated-contract.ts`  |
| `sign-in.openapi.json` | `packages/features/sign-in/model/generated-contract.ts` |

- Every other contract (booking, task, communication, billing, ...) is written by hand as Zod schemas in its owner slice, checked against the backend controller, request/response DTOs, validation and enums.

## Commands

Run from `frontend/`.

| Command                                    | What it does                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| `pnpm contracts:generate` (`api:generate`) | Regenerate the three `generated-contract.ts` files from the subsets        |
| `pnpm contracts:check` (`api:check`)       | Fail if a generated file differs from its subset; part of `pnpm typecheck` |

`contracts:check` proves only that generated output matches the reviewed subset. It does not read the backend, derive schemas from Kotlin or check frontend/backend semantics.

## Updating after a backend change

1. Read the source diff: controller, DTO, validation, mapper, enums, auth and serialization.
2. Update the affected subset and the owner slice's Zod schemas.
3. Run `pnpm contracts:generate`, `pnpm contracts:check`, `pnpm test`, `pnpm typecheck`.

## Conventions

- Never edit `generated-contract.ts` by hand and never invent enums, roles, statuses, fields or endpoints; contracts come from the backend source (backend controllers under `backend/src/main/kotlin/com/diid/stayflow/*/adapter/inbound/web/`).
- Zod validates runtime JSON; a TypeScript DTO does not. Use `satisfies z.ZodType<...>` where the runtime shape mirrors the transport type.
- Entity `session` owns tokens and the work-shift summary that travels with the session and the identity read from `/me`; entity `access` owns accommodation permissions and does not import session (apps pass the session scope as primitives); feature `sign-in` owns the sign-in request and response workflow.
- Long integers such as the authorization `revision` are rejected outside the JavaScript safe-integer range instead of being rounded.
- Session `revision` is a local generation counter against stale responses; `scopeId` stays when a token rotates and changes on establish or clear. Tokens never enter query keys.
- Session credentials, passwords, login tickets and provider or QR tokens stay in memory and are never persisted to browser storage.
- Guest device sessions use an opaque HttpOnly cookie; no access or refresh token reaches JavaScript. Calls send `X-StayFlow-Guest: 1`, and POST and DELETE require the configured PWA origin (owner API: `packages/entities/session/api/guest-device-session-api.ts`).
- Backend-facing details of Agency, Support and other contexts live with the backend README and the owner slice, not here ([backend](../../../backend/README.md)).

## Related

- [Frontend workspace](../../README.md) · [Live verification](../verification/README.md)
