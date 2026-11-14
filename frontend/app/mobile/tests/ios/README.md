# Native iOS tests

XCTest launch tests for the Mobile app, run by the `CI iOS` job on the repository-scoped `mac-server` runner.

## Overview

- `LaunchTests.swift` verifies native sign-in input and Vietnamese language persistence after relaunch in a locally signed ARM64 Release Simulator build.
- The tests do not submit credentials or call a production backend. Backend journeys, camera/audio hardware, device signing and TestFlight delivery are outside this suite.
- `CI Frontend` schedules the native iOS job whenever the plan selects Mobile; the Frontend merge gate waits for it. Web-only changes do not need it.

## Commands

From a provisioned Mac checkout:

```bash
APPS='["mobile"]' node frontend/tooling/ci/check.mjs install
APPS='["mobile"]' node frontend/tooling/ci/check.mjs types
APPS='["mobile"]' node frontend/tooling/ci/check.mjs unit
STAYFLOW_IOS_SIMULATOR_UDID=<dedicated-device-udid> node frontend/tooling/verification/mobile/run-ios.mjs
```

`node frontend/tooling/verification/mobile/ci-ios.mjs` runs this sequence while sampling host memory (`memory.jsonl`, `memory-summary.json`); `--native-only` skips the ordinary Frontend checks. Reports, logs, screenshots and native results upload as the `ios-verification` artifact.

## Conventions

- The runner has capacity one and uses a dedicated Simulator; the script shuts it down on success or failure.
- `plugins/withIosScenes.cjs` moves window creation into a single UIKit scene (Debug keeps the launch window that expo-dev-launcher 6 needs and the scene adopts it); prebuild refuses unfamiliar AppDelegate templates or scene manifests instead of overwriting them.
- The deployment target is iOS 15.1. Keep registration, account and signing credentials out of workflows, checkouts and artifacts; runner state lives outside git.

## Related

- [Mobile app](../../README.md) · [Android device E2E](../../../../tooling/verification/mobile/README.md)
