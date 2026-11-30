# sync-pms (PMS synchronization)

Headless feature behind the Extension's DiAgent: it learns how to read a hotel's external PMS, reads the room catalog by that recipe, and imports it into StayFlow. Extension-only; Mobile and Console do not run it.

## Overview

- A hotel is either `StayFlow` (native) or `EXTERNAL` (`pmsProfileId` on the wire, `pmsModeOf` in `entities/property`). Native hotels refuse every sync write with `409 PROPERTY_PMS_MODE_NATIVE`.
- There are no per-vendor DOM profiles: DiAgent learns one reading recipe per hotel and PMS origin, the server keeps it, and later runs read by the recipe with no model call.
- Room statuses and stays are not read yet; nothing in the frontend calls `/room-statuses`.

```text
learnPms ──> recipe/learn ──> navigation (Jev Guard + Judge) ──> draft recipe ──> person confirms
syncPms  ──> recipe/run (readByRecipe) ──> catalog/import ──> Property API /pms-sync/*
                      \--- navigatePms drives the PMS tab through the Extension browser port
```

## Public API

Exported from `index.ts`:

- `api/`: `recipeApi` and `navigationApi` (reads through `entities/pms-automation`, plus the draft, confirm and run commands), `createCatalogImportPort` (the `/pms-sync` import POSTs), `readPmsSyncStatus` (the hotel's last sync).
- `agent/`: `learnPms`, `syncPms`, `syncDue` (one daily reading per hotel day), `agentStatus`, `agentProgress`, `AGENT_LISTS`.
- `recipe/`: `learnRecipe`, `RECIPE_SECTIONS`, `readByRecipe`, `parseReadSpec`, `SIGNED_OUT`.
- `catalog/`: `importCatalog`, `checkCatalog`, `catalogCounts`, `CatalogImportPort`, `CatalogProblem`.
- `navigation/`: `navigatePms` and its result/budget/cache types ([navigation README](navigation/README.md)).
- `control.ts`: `PmsSyncControl`, `PmsSyncState`, `PmsSourceTab`, the port the DiAgent widget drives (`arm`, `openLogin`, `candidate`, `connect`, `confirm`, `relearn`, `syncNow`, `showPms`, `stop`, `read`, `subscribe`).

## Ownership

- Extension App owns the worker (`src/app/background`: `pms-agent.ts`, `pms-navigation.ts`, `pms-client.ts`), session credentials and lifecycle; browser code is in `src/shared/platform/pms-navigation`.
- `entities/pms` (products, `resolvePmsOrigin`) and `entities/pms-automation` (recipe and transport schemas) own the models; `features/select-pms-profile` switches the mode (Owner or Agency, OTP-protected, Console `/owner/settings`).
- Backend `pmsautomation` owns the durable graph, recipes, evidence and model calls; Property owns hotel and room sync.

## Rules

- The PMS origin is the only origin a run may touch; its host permission is requested from the button press that opens or connects it.
- DiAgent never receives the PMS password and never signs in by itself; the user signs in directly. A signed-out tab stops the run with `SIGNED_OUT`.
- Every action, including cache replay, hover and recovery, must pass Guard and Judge; an unsure answer is never success.
- A list counts as read only when it is proven whole (record count, end of list, page size or scroll end); otherwise the result is `NAVIGATION_READ_INCOMPLETE` and the part is learned again.
- A drifted or incomplete recipe ends with `CHANGED`; nothing is imported on failure.
- Catalog import validates every record before sending (blank or repeated names or codes, capacities, unknown room types, more than 5000 records) and never sends or changes a room's status.
- The worker persists only the PMS origin and last sync per hotel in `chrome.storage.local`; never credentials. Logout cancels the run.
- Page text reaches a model only through the masking in `navigation/privacy.ts`; keep it equal to the server's `NavigationPrivacy.kt`. Never log page text.

## HTTP contract

All paths are under `/api/property/accommodations/{id}/pms-sync`, with the session bearer and Property authorization.

| Method/path           | Purpose                                               | Permission                                                                                 |
| --------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `POST /hotel-info`    | Hotel address and details; returns counts             | `property.pms_sync.onboard` until a recipe is confirmed, then `property.pms_sync.realtime` |
| `POST /room-types`    | Room types with four capacities; returns counts       | same                                                                                       |
| `POST /rooms`         | Rooms (a new room starts `DIRTY`); returns counts     | same                                                                                       |
| `POST /room-statuses` | Room status snapshot (not called by the frontend yet) | `property.pms_sync.realtime`                                                               |

Counts are `{ created, updated, unchanged }`; list writes are limited to 5000 items.

## Testing

- `agent/agent.test.ts`, `agent/progress.test.ts`, `recipe/read.test.ts`, `recipe/run.test.ts`, `navigation/navigation.test.ts`: workflow, reading proofs, drift and navigation logic.
- Extension App: `pms-agent.test.ts`, `pms-runtime.test.ts`; browser behavior: `tooling/verification/pms-navigation-browser.test.mjs`.
- Offline benchmarks and live runs: [Jev benchmark](../../../tooling/verification/pms-jev-benchmark/README.md), [selector benchmark](../../../tooling/verification/pms-selector-benchmark/README.md). Fixtures do not establish compatibility with any live PMS.
