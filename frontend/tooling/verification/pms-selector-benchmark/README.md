# PMS selector benchmark

Offline Playwright harness that compares CSS selector generators (`@medv/finder`, `css-selector-generator`) as identity for cached PMS actions. Kept as the evidence behind the decision not to cache a generated selector directly.

## Overview

- `run.mjs` generates a selector per target on synthetic families, replays it after page variants (reload, rerender, reordering, wrappers, tab change, deletion, attribute reuse, disabled target, blocking dialog) and counts exact, multiple, missing and uniquely wrong matches. It also resolves a few read-only public demo pages.
- No LLM calls, no credentials, no service or container; the browser is closed in `finally`.
- `fixtures.mjs` holds the synthetic page families.
- Result: neither library alone is a durable identity. Both can select a different element uniquely after a UI change (reordering, selected-state attributes, reused IDs). A generated selector may supply candidates but must not be cached and executed unattended; the pre-action Guard and post-action Judge stay mandatory.
- The matrix is adversarial; its counts are not a production error rate. It evaluates resolution only, not click side effects.

## Commands

The harness needs the two libraries installed in an isolated, private directory (`artifacts/pms-selector-benchmark`, exact versions, `--ignore-scripts`); installing them needs the owner's permission. From `frontend/`, with an already installed Playwright browser:

```bash
PLAYWRIGHT_BROWSERS_PATH=<browser cache> node tooling/verification/pms-selector-benchmark/run.mjs
pnpm exec eslint tooling/verification/pms-selector-benchmark
```

Evidence is written under the ignored `artifacts/pms-selector-benchmark/` (`synthetic-results.json`, `public-results.json`, `license-audit.json`, notices, screenshots).

## Conventions

- Both libraries are MIT without dependencies; if one is bundled into the Extension, ship its full license notice with the package.
- Do not add hostname-specific rules for either library, and do not repair selectors in the harness.

## Related

- [Verification](../README.md) · [Jev benchmark](../pms-jev-benchmark/README.md) · [Navigation engine](../../../packages/features/sync-pms/navigation/README.md)
