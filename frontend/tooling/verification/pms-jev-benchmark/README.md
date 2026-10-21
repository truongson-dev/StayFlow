# Jev PMS navigation benchmark

Offline, repeatable measurements of the current Jev navigation engine ([navigation](../../../packages/features/sync-pms/navigation/README.md)) on masked captures of the KiotViet Hotel test shop, plus opt-in live runs. Every number comes from the engine's own modules (`screenSignature`, `fingerprint`, `screenLocators`, `resolveCachedAction`, `navigatePms`); server limits are read from `PmsAutomationConfiguration.kt`.

## Commands

From `frontend/`:

```bash
pnpm exec vitest run tooling/verification/pms-jev-benchmark          # offline: no network, browser or model
PMS_JEV_UPDATE_BASELINE=1 pnpm exec vitest run tooling/verification/pms-jev-benchmark/benchmark.test.ts   # after an intended engine change
```

`benchmark.test.ts` prints the report (add `--reporter=default` if the reporter hides console output) and fails when the result differs from `baseline.json`. Review the printed table before recording a new baseline.

## Metrics

| Metric            | Measured by                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Screen identity   | `screenSignature` of two captures of one screen (stable) and of all screen pairs (distinct)                 |
| Element targeting | `target-v2` descriptor learned on one capture, resolved on the other (EXACT / NOT_LEARNABLE / MISS / WRONG) |
| Prompt size       | `navigatePms` on a static screen with a fake backend; context against the server's limit                    |
| PII toward models | Registered pseudonyms found in the exact strings the server forwards to a model                             |
| Ground truth      | `truth.json` facts must appear in the captures and in the model view                                        |

## Fixtures

- `fixtures/kiotviet/<SCREEN>/{a,b}.json`: URL, settle result, the ARIA observation built by the shipped page runtime (`tooling/build/pms-playwright-runtime.mjs`) and a flat DOM record. `truth.json` is written by hand from the captures.
- Everything is masked by `mask.mjs`; capture refuses to write if an original value survives or a PII-shaped value is unregistered, and `benchmark.test.ts` re-checks it. Never commit unmasked captures.
- Re-capture is live and read-only on the PMS; credentials come only from the environment:

```bash
KIOTVIET_SHOP=… KIOTVIET_USER=… KIOTVIET_PASSWORD=… PMS_JEV_GAP_MS=300000 PLAYWRIGHT_BROWSERS_PATH=… \
  node tooling/verification/pms-jev-benchmark/capture.mjs --out tooling/verification/pms-jev-benchmark/fixtures/kiotviet
```

Then review `truth.json` against the new captures and update the baseline.

## Live runs (not CI)

- `jev-live.test.ts` (diagnostic lane `diagnostic-pms-jev`) drives the real engine through `navigationApi` against a StayFlow backend: each goal twice, expecting `REACHED` both times and fewer model calls on the second run. It reports screen and action cache hits and PII toward models. Jev clicks what its Guard approves, so run it only on the test shop.
- `jev-recipe-live.test.ts` learns the hotel's reading recipe (`learnRecipe`), confirms the draft and reads the catalog twice (`readByRecipe`); both readings must make no model call and read as many records as learning did. Only counts are printed, never a record; each learning confirms a new recipe version for that hotel. `PMS_JEV_SECTIONS` limits the sections.

```bash
PMS_JEV_API_URL=… PMS_JEV_ACCESS_TOKEN=… PMS_JEV_ACCOMMODATION_ID=… \
  KIOTVIET_SHOP=… KIOTVIET_USER=… KIOTVIET_PASSWORD=… PLAYWRIGHT_BROWSERS_PATH=… \
  pnpm exec vitest run tooling/verification/pms-jev-benchmark/jev-live.test.ts
```

Prerequisites: the backend runs with `PMS_AUTOMATION_ENABLED=true` and an OpenRouter key; the accommodation is an external-PMS hotel; the token belongs to its Owner or to a Staff member holding `property.pms_sync.onboard`.

## Conventions

- Fixture, truth and baseline files contain only masked data; credentials are never written to files or logs.
- Benchmark numbers are single local measurements, not CI benchmarks; the thresholds are engineering defaults, not measured PMS reliability.

## Related

- [Verification](../README.md) · [Selector benchmark](../pms-selector-benchmark/README.md) · [sync-pms](../../../packages/features/sync-pms/README.md)
