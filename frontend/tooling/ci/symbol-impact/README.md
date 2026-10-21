# Symbol impact experiment

Report-only prototype that traces which tests a source-symbol change could affect. It changes no planner, portfolio, application source or workflow, and it is not production test selection: it must never be used to skip CI checks.

## Overview

```text
baseline + in-memory edits -> two graphs -> changed declarations
   -> reverse references -> candidate tests and witness paths
   -> uncertainty guard -> full fallback where necessary
```

- Any uncertain relation (dynamic loading, unresolved imports, syntax errors, asset changes, export-surface changes) forces a full fallback. Only `selectedTests` expresses that conservative decision; `tracedTests` are research candidates.
- Graph scope is `frontend/{app,packages,tooling}`; declarations (`.d.ts`), generated output and external-library implementations are excluded.
- Framework routing, cross-process relations and platform-specific resolution are not proven by the graph.

## Project structure

- `graph.mjs`: builds declaration/reference and module-initialization edges using each file's nearest tsconfig.
- `select.mjs`: compares baseline and modified declarations, walks reverse edges, keeps browser/live boundary tests.
- `graph.test.mjs`: analyzer fixtures (barrels, aliases, deletion, cycles, effects, unknown imports).
- `experiment.mjs`, `mutation-experiment.mjs`, `real-tests-experiment.mjs`, `full-unit-experiment.mjs`: experiments that apply in-memory mutations and compare selected tests with a bounded or full unit control; they edit no application file and remove their scratch files.

## Commands

From the repository root:

```bash
node frontend/tooling/ci/symbol-impact/experiment.mjs
node frontend/tooling/ci/symbol-impact/mutation-experiment.mjs
node frontend/tooling/ci/symbol-impact/real-tests-experiment.mjs
node frontend/tooling/ci/symbol-impact/full-unit-experiment.mjs   # on an isolated test server; never the full CI pipeline
```

From `frontend/`:

```bash
pnpm exec vitest run tooling/ci/symbol-impact/graph.test.mjs
pnpm exec eslint tooling/ci/symbol-impact/*.mjs
```

Evidence is written under the ignored `artifacts/ci-optimization/symbol-impact/`.

## Related

- [CI scripts](../README.md)
