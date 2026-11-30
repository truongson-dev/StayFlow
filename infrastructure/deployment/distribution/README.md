# Distribution

Build and store-upload tooling for the production app files: Chrome extension, Android app and iOS app. For release operators who prepare store keys and enable one platform at a time.

## Overview

Build and upload happen in two separate places.

- Release files are built only in the **Prod seal** workflow (`.github/workflows/prod-seal.yaml`, dispatched by hand on `release/vX.Y.Z`; see [production](../production/README.md#cd-prod-seal-và-main)). `main` builds nothing.
- `.github/workflows/cd-distribution.yaml` runs on a push to `main` or a manual dispatch on `main` and uploads exactly the sealed files. It never bumps versions and never deploys the backend.
- A platform whose enable variable is missing or `false` is skipped: no job is queued and nothing is reported as published.

```text
Prod seal (release/vX.Y.Z)  run.py build <app>
     -> HEAD and both merge gates green on the same source tree
     -> version/build and source/config trace checks (downgrade, no bump, INITIAL_VERSION)
     -> ledger already has version-build: reuse the exact file; otherwise build with the release signature
     -> check artifact identity + SHA256 -> store write-once in Gitea Packages
     -> entry (key, ledger, sha256 of manifest and each file) -> stayflow-prod-seal/<tree>/seal.json

main  seal.py resolve -> no seal for the tree: every lane stops
     run.py upload <app>  (enabled platforms)
     -> main HEAD is the commit, seal is for the tree; ios null in the seal: warn, no upload
     -> ledger manifest matches the seal sha256, files match their sha256; identity matches main config
     -> already uploaded: Android skips; Extension reads status / resumes review submission; iOS resumes the pending App Store step
     -> write start marker -> store upload -> save receipt
     -> Extension: write submit marker -> DEFAULT_PUBLISH -> pending-review
     -> operator checks the Chrome Web Store Developer Dashboard
     -> iOS: wait for Apple processing -> App Store version + notes -> attach build -> submit for review
        (writes app-store-submitted.json); nobody touches App Store Connect by hand afterwards

cd-ios-notice.yaml (every 30 minutes)  run.py notice-plan -> any submitted iOS build not announced yet?
     -> no: green, Apple not called; yes: run.py notice -> is that build live on the App Store?
        -> announce to installed apps (writes app-store-released.json); not yet -> next tick; Apple rejected -> red
     run.py gitea-release (DISTRIBUTION_RELEASE_ENABLED=true)
     -> tag vX.Y.Z on main, release vX.Y.Z: stayflow-vX.Y.Z.apk/.aab/.ipa, stayflow-extension-vX.Y.Z.zip, SHA256SUMS
     -> download every asset again and compare bytes with the sealed file
```

| Platform | Default target | Not automated |
| --- | --- | --- |
| Extension | Chrome Web Store: upload, review, auto-publish after approval | Metadata, privacy, visibility; Edge and Firefox |
| Android | Google Play track from `PLAY_TRACK` (currently `production`) | Production rollout |
| iOS | Upload IPA, wait for Apple processing, create/fill the App Store version (`releaseType` `AFTER_APPROVAL`), attach the build, submit for review, announce the update once released | Replying to Apple on rejection, metadata beyond release notes, screenshots |

Google and Apple keep their own processing and review. `uploaded-processing-pending` does not prove testers can see the build; check the dashboard after each upload. When Chrome returns `IN_PROGRESS` the job stops with an undetermined state and never uploads again on its own.

## Getting started

### One-time runner setup

CD installs nothing. Runner labels: Extension `stayflow-distribution`, Android `stayflow-distribution-android` (same dedicated release runner, capacity 1, never the PR runner), iOS `stayflow-ios` on the Mac. While the Mac is offline keep `DISTRIBUTION_IOS_ENABLED=false`; if it was enabled meanwhile, the job waits for the runner, so turn the variable off and cancel the waiting run before rerunning.

- Linux runner: own account, home mode `0700`, own rootless Docker and socket; the socket is never mounted into a job container. `act_runner` sets `container.docker_host: '-'`, `privileged: false`, `valid_volumes: []`, capacity `1`; containers are limited to 4 CPU and 8 GiB RAM. No shared work directory, cache or registration with the PR runner. Docker and the runner start through systemd user units with linger.
- Android Gradle home is the Docker volume `stayflow-distribution-gradle` in that rootless Docker: `valid_volumes: [stayflow-distribution-gradle]` and `-v stayflow-distribution-gradle:/var/cache/stayflow-gradle` in `container.options`. Keep `cache.enabled: false`, since the cache server opens an unauthenticated port on the public IP. Only the staging AAB uses the volume; Prod seal builds from a clean Gradle home. Both build with `MOBILE_GRADLE_WORKERS=4`.
- `extension.Dockerfile` builds the Extension-only image at provisioning time, not per job. `android.Dockerfile` inherits the Android CI image by digest and adds Fastlane 2.241.1 and bundletool 1.18.3 with the upstream SHA-256; provision it in the release account's rootless Docker and attach the label `stayflow-distribution-android` to that image. Check Node, pnpm, Java, SDK, Fastlane and bundletool before enabling Android. Registration, config and credentials stay on the host, outside git.
- Both: Python 3, Node **24.15.0**, pnpm **11.25.0**, Git; Fastlane **2.241.1** is checked at run time. Linux needs OpenSSL; Android adds JDK 21, the Expo SDK, `ANDROID_HOME`, `JAVA_HOME`, `apksigner`, `aapt`, `keytool`, `jarsigner` and `BUNDLETOOL_JAR` pointing to the provisioned, checksum-verified bundletool. The Mac needs a suitable Xcode, command-line tools, CocoaPods, `security`, an Apple Distribution certificate and a valid App Store profile.
- Mac runner (`mac-server`, label `stayflow-ios`): run `act_runner` as a **LaunchAgent in the GUI login session** of the CI account (`~/Library/LaunchAgents/com.stayflow.ci.ios-runner.plist`, `LimitLoadToSessionType=Aqua`, loaded with `launchctl bootstrap gui/<uid> ...`) and enable auto-login (FileVault off) so it returns after a reboot. Never use a LaunchDaemon, even with `UserName` or `SessionCreate`: a daemon sees only the System keychain, so Xcode cannot find the key in the temporary keychain and fails with `No signing certificate "iOS Distribution" found`. `ios_signing` checks this right after the import and stops with a clear message. The IPA is exported with `xcodebuild -exportArchive` and method `app-store-connect`; Fastlane only archives, because 2.241.1 accepts only the old name `app-store`, which Xcode 27 no longer lists.
- Pin the native toolchain in the runner image or host. The scripts check Fastlane, Node/pnpm and the Android base/bundletool pins, but not every transitive Ruby dependency. Do not enable a platform before the toolchain and store permissions are verified; the first upload needs acceptance with real keys. Never run a lane on a checkout used for development: Expo creates and deletes the native project of the CI checkout.
- The workflow serializes CD runs and never cancels a running upload. The three platforms are independent in one run; a failing lane does not stop the others.

### Variables and secrets

Set them in the repository Actions Variables and Secrets. Never paste a key into chat, git or logs. Use dedicated, least-privilege service accounts and give them only to the release runner.

Shared:

- `DISTRIBUTION_API_ORIGIN`: exact production HTTPS URL; it must equal the API URL in the build env, path included.
- `DISTRIBUTION_EXTENSION_ENABLED`, `DISTRIBUTION_ANDROID_ENABLED`, `DISTRIBUTION_IOS_ENABLED`: only the string `true` enables; missing means false.
- Per `EXTENSION`, `ANDROID`, `IOS`: `DISTRIBUTION_<APP>_CONFIG_REVISION` (for example `1`; raise it when the build config changes) and `DISTRIBUTION_<APP>_INITIAL_VERSION` (iOS and Extension use `version-build`; Android uses only `version`, see below).
- Secret `DISTRIBUTION_GITEA_TOKEN`: read repository and commit status, read/write Packages under the repository owner. No merge or admin rights.
- Secret `APP_RELEASE_PUBLISH_TOKEN` (Android, iOS, Extension lanes): the same value as `APP_RELEASE_PUBLISH_TOKEN` in the production backend env file. See [update notice](#update-notice).

| Platform | Variables | Secrets |
| --- | --- | --- |
| Extension | `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID` | `CWS_SERVICE_ACCOUNT_JSON`, `DISTRIBUTION_EXTENSION_BUILD_ENV_JSON` |
| Android | `ANDROID_SIGNING_SHA256` (upload-key certificate SHA256), `PLAY_TRACK` (required; currently `production`) | `PLAY_SERVICE_ACCOUNT_JSON`, `DISTRIBUTION_ANDROID_BUILD_ENV_JSON` |
| iOS | `ASC_KEY_ID`, `ASC_ISSUER_ID`, `IOS_TEAM_ID` | `ASC_PRIVATE_KEY` (PEM), `IOS_CERTIFICATE_BASE64` (p12), `IOS_CERTIFICATE_PASSWORD`, `IOS_PROFILE_BASE64`, `DISTRIBUTION_IOS_BUILD_ENV_JSON`; `IOS_DEV_PROFILE_BASE64` only for the [iOS dev client](#ios-dev-client) |

The build env is a JSON object of string values; unknown keys are rejected. The Console URL is a required build input, independent of the API: HTTPS including the base path, production `https://room.diid.vn/console`. It is never derived from the API, looked up at run time or defaulted; an old JSON config must gain the Console key, otherwise the build stops before installing dependencies.

- Extension: `WXT_API_BASE_URL`, `WXT_CONSOLE_URL`, optional `WXT_ACCOMMODATION_ID`, `WXT_ACCOMMODATION_NAME`.
- Native: `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_CONSOLE_URL`, optional `EXPO_PUBLIC_ACCOMMODATION_ID`, `EXPO_PUBLIC_ACCOMMODATION_NAME`.
- Android adds `STAYFLOW_RELEASE_KEYSTORE_BASE64`, `STAYFLOW_RELEASE_PROPERTIES_BASE64`, `GOOGLE_SERVICES_JSON_BASE64`. The properties follow the existing loader (`storePassword`, `keyAlias`, `keyPassword`; the loader replaces the keystore path with a temporary file).
- iOS adds `GOOGLE_SERVICES_PLIST_BASE64`. `IOS_PROFILE_BASE64` must be the base64 of the original `.mobileprovision` file exactly once (CMS-signed); a decoded plist, double base64 or another file is rejected with a clear reason. The profile is installed temporarily into both `~/Library/Developer/Xcode/UserData` (Xcode 16+) and `~/Library/MobileDevice`, then restored, decoded with `security cms -k` into the temporary keychain (the runner's login keychain is locked without a GUI login). It must contain the certificate from `IOS_CERTIFICATE_BASE64`. A `security cms` failure keeps stderr, which holds no secret.

### iOS dev client

- The **iOS dev client** workflow (`.github/workflows/dev-client.yaml`, manual, branch from "Use workflow from") runs the mobile type check and `check.mjs unit shipped` (app and package unit tests), then builds one Expo dev client Debug archive on `stayflow-ios` (`-jobs 4`; no Simulator build) and uploads it to TestFlight as the separate app `com.diid.stayflow.dev` ("StayFlow Dev"). Code: `frontend/tooling/ci/dev-client/ios_dev_client.py`; it reuses `build.py` and `publish.py` and writes no receipt.
- Prerequisites: the app record `com.diid.stayflow.dev` with an internal group `StayFlow Internal`, and the secret `IOS_DEV_PROFILE_BASE64` (App Store profile of that bundle, same rules as `IOS_PROFILE_BASE64`). The certificate, team and App Store Connect key are the ones above. The dev app has no push and no Firebase file.
- Build number is the Gitea run number, version is `app.json`; a rerun after a delivered build only shares it again.

Store-side prerequisites:

- Chrome: Web Store API enabled and the service account linked to the publisher; listing, privacy and 2FA completed in the dashboard.
- Android: the app and package exist, first bootstrap done per Google/Fastlane, Android Publisher API enabled, the service account granted the app and the chosen track.
- iOS: bundle and app record exist, the API key may upload, the contract is valid, the p12 and profile match the team and bundle and have not expired.

### First enablement

Before enabling the Extension, dispatch **CD Extension Connection Check** on `develop` or `main`. It runs on `stayflow-distribution`, confirms Node and pnpm, then calls [Chrome fetchStatus](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/fetchStatus) with the service account from Gitea Secrets; `DISTRIBUTION_EXTENSION_ENABLED` is not needed. The log holds only IDs, status and published/submitted versions, never credentials or the raw response. Green means authentication and listing read worked; it does **not** prove upload permission, a free draft version or a successful upload, which need acceptance with a real upload and review submission.

1. Check which version/build already exist on each store. Choose a version/build that is **unused** in source through a PR; CD never changes numbers silently.
2. Fill the keys, config and first INITIAL_VERSION. Examples from the repo: Extension `0.1.9-0.1.9`, iOS `0.1.9-10` (exactly `version-build`); Android only `version`, for example `0.1.9`, because the Android build is the Prod seal run number, unknown beforehand. These numbers are **not confirmed free on the stores**.
3. Run Prod seal on the release (it uses INITIAL_VERSION for the build step), merge into `main`, enable one platform and dispatch on `main`; accept it on the dashboard before enabling the next.
4. After bootstrap the receipt decides whether a build was uploaded. A runtime/config change without a version/build bump fails clearly. A docs/backend-only change with unchanged app source does not upload again (the Extension still reads status and resumes the review step). The shared-code fingerprint is conservative: it covers all of `frontend/packages` and the lockfile, so a shared change can require a bump even if the app does not use that part. There is no symbol-level dependency graph yet.

## Project structure

| File | Responsibility |
| --- | --- |
| `core.py` | Source fingerprint, CI gate, immutable Gitea Packages (transport, version grammar and release notes come from [`infrastructure/ci/lib`](../../ci/README.md)). `android_version_code` validates the CI run number used as versionCode of every Android build (prod and STAGING); `identity('android', build=...)` takes that number from the caller. |
| `build.py` | Extends the production loader and Android script; packages and checks identity and signature; temporary iOS keychain. `ios_signing` and `export_ios` also sign the STAGING IPA of release CI (same App Store cert/profile) and, with another bundle id, profile secret, configuration and project name, the iOS dev client; `publish.py testflight` uploads it with STAGING "What to Test" notes. `verify_aab` (package, versionCode, versionName, release key signature) is shared by the prod AAB, the release CI STAGING AAB and the CD upload step. `set_android_version_code` writes the run number into `android/app/build.gradle` after prebuild (exactly one `versionCode` line). |
| `publish.py` | Adapters for Chrome API v2, native Fastlane and the App Store Connect API (ES256 token, `asc_app()`, `http`; no second client). `play()` uploads the AAB to a verified Play track (prod: `PLAY_TRACK`; release CI: `internal` with a STAGING release name). Release CI asks the store first with `play_has_build` (Play Developer API, temporary edit plus `bundles.list` by versionCode) and `testflight_has_build` (App Store Connect `builds` by app, build number and version); an existing build writes a receipt without uploading again. `app_store_versions` reads the App Store version and its attached build; `app_store_serves_build` uses it to learn whether the App Store serves the sealed build. `asc_app`, `testflight` and the `testflight_*` functions take the bundle id (default `com.diid.stayflow`). `testflight_share` adds the processed build to the internal tester group `StayFlow Internal` (`TESTFLIGHT_INTERNAL_GROUP`, the dev app has one of the same name); adding it twice changes nothing. API errors expose only Apple's enum-style code (for example `STATE_ERROR`), never the response body. No app business logic. |
| `run.py` | Orchestrates `build` (Prod seal), `plan` / `upload` / `gitea-release` (main), `notice-plan` / `notice` (iOS timer workflow), evidence and retry control. The `upload` path does not import `build.py`. |
| `check_extension.py` | Checks credentials and reads the Chrome listing status; no build, upload or publish. |
| `extension_release.py` | Submits for review through the official API, matches versions, prevents duplicates, writes release evidence. |
| `app_store_release.py` | App Store lifecycle after the iOS upload (wait for processing, version, notes, build, review, announcement); same pattern as `extension_release.py`. |
| `release_notice.py` | Tells the backend about a released build ([update notice](#update-notice)). |
| `release-notes/<X.Y.Z>.txt` | The only source of App Store "What's New" per version. |
| `extension.Dockerfile`, `android.Dockerfile` | Runner images for the Extension and Android lanes. |
| `tests/` | Policy and adapter tests with fakes; no store calls. |

## Conventions

### Android build number (versionCode)

- The only source is the Gitea run number (`github.run_number`) of the Prod seal run: strictly increasing across the repository, 1 to 2100000000, validated by `core.android_version_code`. `app.json` `android.versionCode` is only the local default; CI overwrites it in Gradle and **nobody bumps it by hand**. The seal stores it as the manifest/receipt `build` (key `version-run`).
- CD on `main` never recomputes it. `version` comes from source and must equal the sealed `version`; `build` comes from the sealed manifest. Right before upload `verify_aab` checks the AAB bytes carry the right versionCode, versionName, package and the `ANDROID_SIGNING_SHA256` signature. Any mismatch stops before the upload start marker.
- A new Prod seal dispatch means a new AAB with a new number. A tree that already has a seal skips the build job. If a seal was not completed (for example another lane failed) and you dispatch again, the new run has a new number and Android builds again; the old run's AAB stays in the ledger but is not referenced by any seal, and there is no recovery logic for it. A rerun of the same run keeps its number (not yet verified on Gitea), so it fetches the exact ledger file.
- The guard "runtime changed without a version/build bump" no longer blocks Android, since every build has its own number; it still applies to iOS and the Extension. Version downgrade and non-increasing build number checks still apply.
- The Android INITIAL_VERSION is only `version`, needed only while the ledger has no Android receipt; afterwards no variable is required for later releases.
- `PLAY_TRACK` must match the Play Console track ID exactly (no default to `internal`). The track is recorded in manifest, receipt and config fingerprint; changing it for the same version/build is blocked before build and upload. 0.1.10 used `MVP` (closed testing); from 0.1.12 it is `production`. `uploaded-track` only confirms that the upload command succeeded; confirm the build and release state on Google Play.

### Update notice

- `release_notice.py` sends one `PUT {DISTRIBUTION_API_ORIGIN}/api/configuration/app-updates/releases/{ANDROID|IOS|EXTENSION}` with the sealed version and build (Android `versionCode`, iOS `CFBundleVersion`, Extension = manifest version `X.Y.Z` that the Chrome Web Store accepted, sent after review submission) once the store accepted the build and the receipt is written. Installed apps then show "Có bản mới" and open the production store page; an extension installed from the Web Store gets the new version through Chrome and must be reloaded.
- A missing token stops the lane before upload. If the backend returns an error the lane is red but the upload stays: rerun CD, the lane sees `already-uploaded` and only resends the notice (the same build changes nothing and keeps notes or an Admin withdrawal).
- Android and the Extension announce right after upload. **iOS does not**: see the next section.

### iOS App Store review and update notice

After the IPA upload the iOS lane continues until App Store review, like Android: nobody touches App Store Connect by hand. It runs in the same `ios` job of **CD Distribution** with `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY` (Admin API key) and the usual token and ledger.

```text
receipt.json  uploaded-processing-pending  (IPA reached Apple; immutable, never edited)
   | wait for Apple to process the build, at most 45 minutes (timeout: red, "upload stays, rerun CD")
   | build must have usesNonExemptEncryption=false (already in the IPA via app.json); missing: red,
   | never patched, fix the source and produce a new build number
   | find/create the App Store version (releaseType AFTER_APPROVAL), fill whatsNew in EVERY localization,
   | attach the exact build, create review submission + item, submit
   v
app-store-submitted.json   state submitted-for-review  (written after Apple confirms)
   | Apple approves and releases (AFTER_APPROVAL); the timer workflow asks every 30 minutes
   v
app-store-released.json    state released  (backend notified; result published or withdrawn-by-admin)
```

- Every step reads before it writes and treats "already done" as success, so rerunning CD after a mid-way failure continues in place without duplicates: an existing version, attached build, correct notes and this version's unsent submission are reused.
- A version in `WAITING_FOR_REVIEW`, `IN_REVIEW`, `PENDING_APPLE_RELEASE`, `PENDING_DEVELOPER_RELEASE`, `READY_FOR_DISTRIBUTION`, `READY_FOR_SALE` (and later processing states) counts as submitted; if its attached build differs from the sealed build the lane is red, because Apple does not allow replacing it.
- `REJECTED`, `METADATA_REJECTED`, `DEVELOPER_REJECTED`, `INVALID_BINARY`, `WAITING_FOR_EXPORT_COMPLIANCE`, `DEVELOPER_REMOVED_FROM_SALE`, `REMOVED_FROM_SALE`, `PENDING_CONTRACT` need a person: red with the exact state. An unknown state, or `appVersionState` and `appStoreState` contradicting each other, is red; the code does not guess.
- `PENDING_DEVELOPER_RELEASE` (approved but waiting for manual release, against `AFTER_APPROVAL`) turns the announcement step red so an operator releases it.
- Evidence written to the ledger is deterministic (no time, no Apple ID), so it never collides with immutability.
- `release_notice.announce` asks App Store Connect (`appStoreVersions` by app, `versionString` and platform IOS, with the attached build). It sends the `PUT` only when that version is released (`appVersionState` `READY_FOR_DISTRIBUTION`, or the old `appStoreState` `READY_FOR_SALE`) **and** the attached build is the sealed build. Otherwise the `notice` result is `awaiting-app-store-release` with a `::notice::` log line, and the timer workflow sends the notice after Apple releases; no manual dispatch is needed. An unreadable App Store state (API error, missing permission, unexpected response) is red: nothing is sent and nothing is skipped. The lane's `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_PRIVATE_KEY` are enough (the app is looked up by bundle id).

Release notes ("What's New") live in **one place**: `infrastructure/deployment/distribution/release-notes/<X.Y.Z>.txt`, UTF-8 Vietnamese text, at most 4000 characters (Apple's limit), not empty, no control characters. The release cutter writes it in release prep, together with the version bump (AGENTS.md "Release" step 1). **Prod seal stops at `seal.py precondition`**, before any registry or store call, when the file for the sealed version is missing or invalid. The file is part of the iOS `source_fingerprint`, hence of the manifest and the seal `manifest_sha256`: changing notes for a build whose IPA is already uploaded means a different build and needs a higher `ios.buildNumber`.

**CD iOS Update Notice** (`.github/workflows/cd-ios-notice.yaml`, cron every 30 minutes plus manual dispatch, own concurrency group `cd-ios-notice` so it never replaces a queued CD run):

- Job `plan` (standard runner) only reads the ledger: there is work only when `DISTRIBUTION_IOS_ENABLED` is `true` **and** the newest iOS build has `app-store-submitted.json` but no `app-store-released.json`. No work: green, Apple not called, nothing written, the Mac runner not used.
- Job `notice` (`stayflow-ios`) runs `run.py notice`: it asks the App Store; a released sealed build calls `release_notice.announce` (keep `USER_AGENT`) and writes `app-store-released.json` exactly once; otherwise it waits for the next tick; an Apple rejection or a state that needs a person is **red with the state**.
- Once `app-store-released.json` exists the next tick does nothing.

Not yet proven by local tests (only a fake App Store Connect): the real Apple calls, the order and shape of `reviewSubmissions`, and whether `usesNonExemptEncryption` is already present as soon as `processingState` becomes `VALID`. Accept these on the first iOS build that follows this flow.

### Chrome: review submission and publish confirmation

With the Extension enabled, CD no longer stops at a draft: after saving the upload receipt it calls `publish` with `publishType=DEFAULT_PUBLISH`, `skipReview=false`, `blockOnWarnings=true`. When Google approves, it publishes with the visibility currently set on the Dashboard. CD never changes visibility or rollout silently, never skips review, never edits listing or privacy and never writes Chrome release notes. Complete the initial declarations before enabling and update the Dashboard before publishing when permissions, data or metadata change; the API does not expose enough metadata for CD to prove the privacy declaration is still correct. No browser automation in the pipeline.

- `receipt.json` is evidence of the **upload**, not of publishing. New receipts record publisher and item so a draft of another target is never used; an old receipt without `chrome_item` stops and is not upgraded into a publish. Upload/review is not accepted by local tests or the connection check alone.
- Before the POST, CD writes an immutable `publish-attempt.json` bound to the manifest hash and store identity. If the response is lost, the next run reads `fetchStatus`: the right version pending or published means no resend; if unconfirmed it stops. If you verified that Google did **not** receive the submission, dispatch CD Distribution with `publish_retry_ack` = the SHA256 of **publish-attempt.json** (the log prints the hash); this differs from `retry_ack` for the upload. The ack never overwrites an existing submission and never resubmits a rejected or cancelled build. After fixing a rejected version, prepare a new version; never delete receipts or markers to force a run, and never edit the draft by hand between upload and review.
- No scheduled job watches the Extension. After submission the operator checks the Developer Dashboard, or runs **CD Extension Connection Check** by hand. **CD Distribution** still matches the exact version when submitting or resuming a delivery that already has a receipt:
  - `pending-review` / `submission-awaiting-confirmation`: not published; never report published.
  - `published`: `fetchStatus` confirms the version and state `PUBLISHED`; `published.json` goes to Packages and the upload receipt is untouched.
  - `published-to-testers`: right version but testers only; separate evidence `published-to-testers.json`, not public.
  - Rejected, cancelled, staged, policy warnings, another target or unclear state: stop and ask for a Dashboard check. A review is never cancelled automatically.
- A submission that has not finished blocks uploading a new version so the in-review build is not lost.

### Artifacts, retry and Gitea release

- Binaries, manifest and receipts live in Generic Packages `stayflow-distribution-{app}` under the repository owner, key `version-build`; the workflow also keeps an artifact for 30 days. Never edit or delete an uploaded package. Packages hold distributable binaries, not keys, Firebase sources, keychains or signing logs. A build carries the public client configuration the app needs to work.
- If the network drops after sending to the store, the marker `upload-attempt.json` prevents blind retry. Check the store first:
  - Store did not receive it: dispatch the same platform with `retry_ack` = SHA256 **of manifest.json** (also `manifest_sha256` in the seal); it reuses the old binary from Packages and verifies the checksum, no rebuild.
  - Store received it: **do not retry the upload**. There is no automatic receipt reconcile yet; confirm on the dashboard and handle the receipt operationally before continuing. Never create a fake receipt to pass a gate.
  - Missing or corrupt cache, a half-uploaded package or source/config mismatch: stop and investigate; never silently build a different binary for the same version. `main` has no build path to fall back to.
- Gitea release (job `gitea-release`): variable `DISTRIBUTION_RELEASE_ENABLED=true` (Gitea forbids variable names starting with `GITEA_` or `GITHUB_`), secret `DISTRIBUTION_GITEA_TOKEN` passed as `GITEA_RELEASE_TOKEN`, needs repository write. It attaches only ledger bytes that match the seal and never builds twice. An existing asset with the same name must have the same bytes, otherwise the job stops. A seal without an IPA yields a release missing `.ipa` and a "release incomplete" warning; per AGENTS.md add it before the release counts as complete.

### Gitea verification contract

Distribution compares real Git tree objects from the full checkout before reusing parent CI evidence. The Gitea commit response nests `tree` under `commit`, and this server returns a commit alias in that field, so it is not used as a tree object ID. Status history is paginated until empty because the server can cap the page size. Only synthetic `skipped` entries with no job target are ignored; a newer real job failure, pending result or skip still blocks delivery. Generic file bytes use `/api/packages`, package metadata uses `/api/v1/packages`.

## Testing

```sh
python3 -B -m unittest discover -s infrastructure/deployment/distribution/tests -v
```

The tests use fake store and Gitea and need no keys. They prove policy, retry, checksum, gate and track selection; they do **not** prove a real upload or Apple processing. Before enabling production, accept each platform's first delivery on a runner holding the keys.

## Related

- [Deployment overview](../README.md)
- [Production and the Prod seal](../production/README.md#cd-prod-seal-và-main)
- [Staging](../staging/README.md), which uploads the STAGING AAB and IPA through the same scripts
- [CI guide](../../../.github/README.md)
- Official docs: [Chrome upload](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/media/upload), [Chrome publish](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/publish), [Chrome fetchStatus](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/fetchStatus), [Chrome service accounts](https://developer.chrome.com/docs/webstore/service-accounts), [Google Play setup](https://developers.google.com/android-publisher/getting_started), [Fastlane supply](https://docs.fastlane.tools/actions/supply/), [Apple upload builds](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds), [Fastlane TestFlight](https://docs.fastlane.tools/actions/upload_to_testflight/)
