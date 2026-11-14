# Mobile App

Expo/React Native staff app (Android first, iOS supported) used by hotel staff and owners for tasks, channels and voice, notifications and the management dashboard.

## Overview

- `app/` holds Expo Router files only; `src/app` is the FSD App layer. Keep screen markup out of Router files.
- Phone and tablet share the same screens and permission checks; the workspace is capped at 960 points wide.
- Mobile communicates; the desk operates: reception actions (check-in, checkout, folio) live in the Extension and Console.
- Non-manager staff reach operational screens only on duty (work-shift gate); Owners and managers keep their access.
- Native pieces: config plugins in `plugins/` and the local Expo module `modules/stayflow-ios-services` (APNs to FCM mapping, iOS only).

```text
app/_layout.tsx ─> src/app/bootstrap ─> pages/* ─> widgets/* ─> @repo/* + @di/ui
app/index.tsx   ─> public page API       src/shared/platform = Expo/native adapters
```

## Getting started

Requires JDK 21 and the Android SDK for native builds; nothing is installed automatically. From `frontend/`, after `pnpm install --frozen-lockfile`:

```bash
pnpm dev:mobile                          # Expo dev client server (development env)
pnpm --filter @repo/mobile android       # expo run:android
bash app/mobile/android.sh release:dev   # standalone APK against the development API (no Metro)
```

iOS without a Mac: dispatch the **iOS dev client** workflow on your branch (Gitea "Use workflow from"). It tests, then uploads the dev client "StayFlow Dev" (`com.diid.stayflow.dev`) to TestFlight. Install it once from TestFlight, run `pnpm dev:mobile`, enter the Metro URL in the app (plain HTTP is allowed in this variant only) and JavaScript reloads live. Dispatch again when native code changes (native dependencies, config plugins, local modules, native `app.json`/`app.config.ts` settings, Expo SDK) and before the TestFlight build expires (90 days). The dev client has no push.

On a new checkout the native project must exist first (from `app/mobile`):

```bash
NODE_ENV=development node scripts/with-build-env.cjs pnpm exec expo prebuild --platform android --no-install
```

## Commands

| Command                                 | What it does                                                        |
| --------------------------------------- | ------------------------------------------------------------------- |
| `pnpm dev`                              | Expo dev-client server with development env                         |
| `pnpm android` / `pnpm ios`             | `expo run:android` / `expo run:ios` with development env            |
| `pnpm build`                            | Expo Android JS export with production env (`dist/`; not an APK)    |
| `pnpm build:dev`                        | Same export with development env                                    |
| `pnpm typecheck` / `pnpm lint`          | `tsc --noEmit` / ESLint                                             |
| `bash android.sh release`               | ARM64 release APK, production env fetched over SSH, embedded JS     |
| `bash android.sh release:dev`           | ARM64 release APK with development env and the Compose instance API |
| `bash android.sh apk` / `aab`           | Production release APK / release AAB (armeabi-v7a, arm64-v8a)       |
| `bash android.sh debug`                 | ARM64 debug APK with development env (needs Metro at runtime)       |
| `bash android.sh pair IP:PAIR_PORT`     | Pair a device over wireless debugging                               |
| `bash android.sh install IP:PORT [APK]` | Install an existing APK (default: release APK)                      |
| `bash android.sh deploy IP:PORT`        | Build the release APK, connect and install                          |

Release output: `android/app/build/outputs/apk/release/app-release.apk`. `pnpm --filter @repo/mobile open:redroid-dev` runs `scripts/open-redroid-dev.sh`.

## Configuration

- Names and schema: [.env.example](.env.example). Development reads the local development env; release reads the production env fetched over SSH (`STAYFLOW_PRODUCTION_ENV_HOST` overrides the alias). Loaders: `tooling/build/with-development-env.cjs` and `with-production-env.cjs`, wrapped by `scripts/with-build-env.cjs`. See [build configuration](../../tooling/build/README.md).
- Public settings: `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_CONSOLE_URL` (required, includes the deployed base path), `EXPO_PUBLIC_ACCOMMODATION_ID`, `EXPO_PUBLIC_ACCOMMODATION_NAME`. Never prefix credentials with `EXPO_PUBLIC_`.
- Release signing and Firebase (private build env): `STAYFLOW_RELEASE_KEYSTORE_BASE64`, `STAYFLOW_RELEASE_PROPERTIES_BASE64`, `GOOGLE_SERVICES_JSON_BASE64`, `GOOGLE_SERVICES_PLIST_BASE64` (iOS). Development alternatives: `STAYFLOW_RELEASE_SIGNING`, `GOOGLE_SERVICES_JSON`, `GOOGLE_SERVICES_PLIST`. Keep the signing identity unchanged so installed apps can update.
- Development instance: `STAYFLOW_DEV_INSTANCE`, `STAYFLOW_DEV_API_URL`. Build machine: `JAVA_HOME`, `ANDROID_HOME` / `ANDROID_SDK_ROOT`, `MOBILE_GRADLE_HEAP`, `MOBILE_GRADLE_WORKERS`. Metro: `REACT_NATIVE_PACKAGER_HOSTNAME`, `RCT_METRO_PORT`.
- `STAYFLOW_IOS_DEV_CLIENT=1` (set only by `tooling/ci/dev-client`; any other value fails) makes `app.config.ts` produce the dev client: name `StayFlow Dev`, bundle id `com.diid.stayflow.dev`, plain HTTP allowed. Unset leaves the app identity of `app.json`.
- Push needs a Firebase configuration for the app's actual package (`com.diid.stayflow`); an Expo export does not prove push or microphone behavior.

## Project structure

```text
app/mobile/
├── app/            # Expo Router: _layout.tsx, index.tsx
├── src/
│   ├── app/        # bootstrap, config, providers (FSD App layer)
│   ├── pages/      # screen slices (tasks, channels, home, notifications, settings, support, ...)
│   ├── widgets/    # UI blocks (mobile-navigation, task-card, voice-controls, ...)
│   └── shared/     # platform adapters (storage, files, push, preferences)
├── plugins/        # Expo config plugins and native Kotlin/Swift sources
├── modules/        # local Expo modules (stayflow-ios-services)
├── scripts/        # with-build-env.cjs, open-redroid-dev.sh, native-build-slot.gradle
├── tests/          # native Android (Voice) and iOS (XCTest) tests
├── android.sh      # Android build/install wrapper
└── app.config.ts · app.json · metro.config.cjs
```

## Conventions

- Follow the workspace rules in [frontend/README.md](../../README.md#conventions).
- Router files and native plugins stay thin; business behavior lives in shared packages.
- Widgets are added only for a real UX responsibility, exposed through `index.ts`, and never import pages, app wiring or other widgets. Slice rules: [widgets](src/widgets/README.md).
- Channel, task and support conversations share the `@di/ui` compact chat components; do not fork them per screen.
- The work-shift gate decides operational admission: GET reads may refresh an established workspace, writes wait for a fresh duty check; voice and chat resources need live duty verification.
- The iOS Firebase bridge keeps token ownership in TypeScript ([module README](modules/stayflow-ios-services/README.md)); Android stays on Expo notifications.
- The `expo-camera` patch in `frontend/patches` must stay pinned; compilation and Simulator tests do not prove camera optics.

## Testing

- Unit tests are colocated and run with `pnpm test` from `frontend/`; browser component tests (for example `mobile-chat-browser.test.mjs`) run via `FE_BUILT_APPS=mobile node tooling/ci/run-tests.mjs component-mobile`.
- Android device E2E (Maestro on Waydroid): [tooling/verification/mobile](../../tooling/verification/mobile/README.md).
- iOS native CI: [tests/ios](tests/ios/README.md).

## Related

- [Frontend workspace](../../README.md) · [Extension](../extension/README.md) · [Build configuration](../../tooling/build/README.md)
