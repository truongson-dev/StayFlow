# Android device E2E

Maestro suite that runs the native StayFlow APK on a Waydroid host against a disposable backend fixture. Vietnamese is the canonical test language; the suite never changes the system locale.

## Overview

- Each run gets a new backend, PostgreSQL, Mailpit and LiveKit from `run-headless-live.mjs`. Before the flows, `prepare-notification.mjs` arranges the guest side through the public API (receptionist B registers a stay in room 104 and its guest asks for towels).
- All six flows are required; dependent flows stop at the first failure.

| Flow                                | Device assertions                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `01-session`                        | Staff password and email OTP, four-hour shift, session restoration                        |
| `02-task`                           | Claim the arranged request, send chat, restart, read the persisted message                |
| `05-notifications`                  | Real guest reply, open notification into chat, mark inbox read                            |
| `06-complete-task`                  | Photo-library selection, upload evidence, complete task, read-only completed UI           |
| `07-complete-task-without-evidence` | Claim a second request, complete it with no photo or note                                 |
| `04-settings`                       | Select Vietnamese, restart, end shift, off-duty gate and signed-out state survive restart |

- The runner also reads the disposable database to require completed tasks, the expected evidence attachments, the outgoing message, the read notification and no remaining active shift or refresh session. Business state changes happen only through the native UI or public APIs; fixture SQL only seeds and reads.
- CI (`tooling/ci/e2e.mjs`, `tooling/ci/waydroid.mjs`) runs the suite whenever the plan selects Mobile; see the [Waydroid host setup](../../../../infrastructure/ci/waydroid/README.md).

## Getting started

Needs the repository toolchain (Node, pnpm, JDK 21, Android SDK, Maven), locked frontend dependencies, the pinned fixture images from `tooling/ci/config.json`, and a host with Waydroid, a headless Wayland session, a connected ADB device, Maestro and Java 21. The CI report parser needs `defusedxml==0.7.1` (`MOBILE_E2E_PYTHON` may point to an environment containing it). No script installs host software.

From `frontend/` in an isolated worktree:

```bash
export JAVA_HOME=<jdk-21> ANDROID_HOME=<android-sdk> ANDROID_SDK_ROOT="$ANDROID_HOME"
export MOBILE_E2E_HOST=<ssh host or local> MOBILE_E2E_DEVICE=<adb serial> MOBILE_E2E_PYTHON=<python with defusedxml>
node tooling/verification/mobile/run-ci.mjs                       # full gate
node tooling/verification/mobile/run-matrix.mjs                   # current installed APK and jar only
FE_HEADLESS_PORT=18781 MOBILE_E2E_LOCALE=vi node tooling/verification/run-headless-live.mjs --mobile   # one fresh fixture
```

`run-ci.mjs` prepares WXT types, runs the format, quality, type and unit gates for mobile and shared tooling, builds the fixture backend jar and the x86_64 test APK, runs the Robolectric tests, checks the bundled fixture URL and ABI, verifies the APK checksum after transfer, installs it and runs the suite.

## Configuration

- `MOBILE_E2E_HOST` (`local` uses local ADB and Maestro, no SSH forwarding), `MOBILE_E2E_DEVICE`, `MOBILE_E2E_PYTHON`, `MOBILE_E2E_MAESTRO`, `MOBILE_E2E_JAVA_HOME`, `MOBILE_E2E_LOCALE`, `MOBILE_E2E_REPORTS` (default `frontend/test-results/mobile-waydroid/<run-id>`; use a fresh directory per run), `MOBILE_E2E_SSH_CONFIG`.
- Remote loopback ports 18781 and 18782 and local 18781 must be free; the runner forwards them over SSH and removes its tunnel and ADB reverse afterwards. The caller owns Waydroid startup and shutdown.

## Conventions

- The test APK permits HTTP only to `127.0.0.1`, ignores `.env` and production signing files and uses a fresh Metro cache. It is generated only in `app/mobile/android/`; never distribute it. The APK check rejects production API origins and other production URLs.
- OTP helpers snapshot the mailbox before submission and reject stale messages, wrong recipients, ambiguous deliveries and wrong-language content; they preserve leading zeroes (`helpers.test.mjs`).
- One matrix at a time owns the device and fixed fixture port 18781. Local gates take `/run/lock/stayflow-waydroid-device.lock`; a competing invocation exits with 75.
- Raw Maestro logs can contain disposable passwords and OTPs; artifact directories are private. Missing, failed or skipped JUnit flows fail report verification.
- Photo evidence uses imported media; the runner deletes `Pictures/icon*.png` left by earlier runs. FCM delivery is disabled in fixtures, so the inbox test proves server notification creation, retrieval, navigation and read state, not push transport. Waydroid results are functional, not phone performance benchmarks.
- Credential rejection is covered lower down (Mobile real-API suite, authentication controller tests, `AuthenticationPage` component test); language selection and persistence stay in `01-session`.

## Related

- [Verification](../README.md) · [CI scripts](../../ci/README.md) · [Mobile app](../../../app/mobile/README.md) · [Waydroid host](../../../../infrastructure/ci/waydroid/README.md)
