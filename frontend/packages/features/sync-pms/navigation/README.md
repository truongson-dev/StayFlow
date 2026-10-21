# PMS navigation engine

Pure runner that drives an external PMS tab to a described screen using a shared per-hotel screen graph, ranked targets and a model-backed Guard/Judge loop. Part of [sync-pms](../README.md).

## Overview

- Scope: reach a screen. Extraction and room reconciliation live in `recipe/` and `catalog/`.
- Current design: `screen-v2` screens and `target-v2` target descriptors; offline numbers in the [Jev benchmark](../../../../tooling/verification/pms-jev-benchmark/README.md).
- Known paths replay from the cache; at the end of known paths the Explorer chooses the next control; a Judge confirms every executed step.
- The graph is shared by every actor of one accommodation on one PMS origin; runs, decisions and idempotency keys stay private to the actor.

```text
observe ─> Goal check ─> known edge? ──yes──> replay ─┐
                │ no                                   │
                └> Explorer (Choice) ─> Guard ─> execute ─> observe ─> Judge ─> learn edge
```

## Files

- `runner.ts`: `navigatePms`, budgets, run memory, recovery. `screen.ts`: screen signature. `fingerprint.ts`: page state. `locator.ts`: target descriptors. `evidence.ts`, `tree.ts`: masked evidence. `memory.ts`: run memory. `privacy.ts`: model-view masking. `navigation.test.ts`: pure tests.

## Rules

- Identities: page state (`aria-semantic-v3`, SHA-256 of the masked ARIA tree) guards one approved action and is never a graph key; the screen (route + structural skeleton) is the graph node. The backend recomputes the same screen signature (`NavigationScreen.kt`).
- Every action, including hover, cache replay and recovery, passes Guard; every executed step is observed and judged. An unknown or unsure result is neither success nor a proven dead end.
- Guard approves a click at 0.90 and a hover at 0.75; Judge and the goal check need 0.85. Thresholds are configurable engineering defaults, not measured PMS reliability.
- The page must not change between Guard and dispatch: after Guard, re-observation must keep the semantic state, document ID and exact candidate ref. A reload during Guard needs a new Guard decision.
- Refs and document IDs are execution guards and are never cached; historical refs are never replay targets.
- Target descriptors are rebuilt by the backend from observed candidates; replay resolves only when all strategies that still name one candidate agree, otherwise it is drift and falls back to discovery.
- A record (table row or numbered item) is data: its descriptor keeps the structure only, never names, text or attribute values, and resolves only with the run's record key.
- Privacy: person and shop data are masked before any text reaches a model (`privacy.ts`, `privacy-v2`); change it together with the server's `NavigationPrivacy.kt` and keep the shared vectors equal. Never log page text.
- Retries, observation retries, model calls and recovery all consume bounded run resources; context is never truncated mid-object (stop with context-limit instead).
- A recipe run writes no edge; the server refuses a recipe run's transition.
- Cross-origin frames are unavailable evidence: the runner reads and acts only inside the selected PMS origin.

## Browser boundary

- The Extension bundles Playwright's own injected ARIA implementation as a local static asset; the build rejects another version until its adapter is reviewed. No remote code, eval or Node runtime in the extension.
- CSS paths come from the bundled `css-selector-generator`; the adapter rejects positional selectors, UUID-shaped IDs and mutable-state attributes, and requires one match per document or open Shadow DOM scope.
- `CLICK` uses local actionability checks and DOM dispatch; a delegated grid row never approves a nested independent control. `HOVER` moves the real pointer with `chrome.debugger`, attached lazily and detached on run exit.
- A page is settled only when its own-origin requests have ended (`chrome.webRequest`) and frames report no completed resource for 500 ms (cap 5 s).
- The executor shows a cursor flight, caption and click ripple (`navigation-cursor.ts`); the overlay is ARIA-hidden and does not alter the fingerprint.

## Ownership

- This folder owns the runner, graph traversal, adaptive context and run memory; `entities/pms-automation` owns public models and transport schemas; `shared/platform` owns the observation/ref execution port that the Extension implements.
- Backend `pmsautomation` owns the durable scoped graph, cache, evidence and model calls with server credentials.

## Testing

- Pure tests cover branching, context budgets, cache misses, Guard denial, stale decisions, recovery and finite stopping; browser tests cover real snapshot/ref behavior and the Extension transport (`tooling/verification/pms-navigation-browser.test.mjs`, `pms-navigation-worker-browser.test.mjs`); PostgreSQL tests cover scope isolation and atomic learning.
- Live Jev/LLM and real-PMS runs need configured access and are reported separately from fixtures; see the [Jev benchmark](../../../../tooling/verification/pms-jev-benchmark/README.md).
