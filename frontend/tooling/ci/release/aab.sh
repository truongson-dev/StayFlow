#!/usr/bin/env bash
# Staging AAB for Google Play internal testing: the production application (com.diid.stayflow) built for the fixed
# staging backend and signed with the production release key. It runs on the dedicated signing runner
# (stayflow-distribution-android, the Prod seal's image) directly: that image holds JDK 21, the Android SDK and
# bundletool, and the release key never reaches a PR runner.
# versionCode is AAB_VERSION_CODE, the CI run number (artifacts.py android_version_code); the packaged
# identity and signing key are checked by `artifacts.py check-aab` (infrastructure/deployment/distribution/build.py verify_aab).
set -euo pipefail
cd "$(dirname "$0")/../../.."
case "${1:-}" in
  build)
    : "${EXPO_PUBLIC_API_BASE_URL:?run through artifacts.py run aab}"
    : "${EXPO_PUBLIC_CONSOLE_URL:?run through artifacts.py run aab}"
    : "${AAB_VERSION_CODE:?run through artifacts.py run aab}"
    : "${GOOGLE_SERVICES_JSON_BASE64:?the staging AAB needs Firebase: DISTRIBUTION_ANDROID_BUILD_ENV_JSON}"
    : "${STAYFLOW_RELEASE_KEYSTORE_BASE64:?the staging AAB needs the release key: DISTRIBUTION_ANDROID_BUILD_ENV_JSON}"
    : "${STAYFLOW_RELEASE_PROPERTIES_BASE64:?the staging AAB needs the release key: DISTRIBUTION_ANDROID_BUILD_ENV_JSON}"
    : "${ANDROID_SIGNING_SHA256:?the release key fingerprint is the repository variable ANDROID_SIGNING_SHA256}"
    mobile="$PWD/app/mobile"
    temporary=$(mktemp -d)
    trap 'rm -rf -- "$temporary"' EXIT
    # Firebase (FCM) as infrastructure/deployment/distribution/build.py does: a private file whose path prebuild reads (it copies
    # the file into android/app). Piped, not a here-string: older bash writes a here-string to a temp file.
    (umask 077 && printf '%s' "$GOOGLE_SERVICES_JSON_BASE64" | base64 -d > "$temporary/google-services.json") \
      || { echo 'GOOGLE_SERVICES_JSON_BASE64 is not valid base64' >&2; exit 1; }
    # Config-plugin code during prebuild never sees the release key or the encoded Firebase file; Gradle gets them
    # through android.sh (with-build-env.cjs turns them into private files), as in the production build.
    env -u GOOGLE_SERVICES_JSON_BASE64 -u STAYFLOW_RELEASE_KEYSTORE_BASE64 -u STAYFLOW_RELEASE_PROPERTIES_BASE64 \
      GOOGLE_SERVICES_JSON="$temporary/google-services.json" \
      bash -c 'cd "$1" && node node_modules/expo/bin/cli prebuild --platform android --no-install --clean' _ "$mobile"
    # The CI run number, the same helper as the production build (infrastructure/deployment/distribution/build.py).
    env -u STAYFLOW_RELEASE_KEYSTORE_BASE64 -u STAYFLOW_RELEASE_PROPERTIES_BASE64 -u GOOGLE_SERVICES_JSON_BASE64 \
      python3 tooling/ci/release/artifacts.py set-version-code "$mobile/android/app/build.gradle"
    export NODE_ENV=production CI=1 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1
    # The signing runner's 4 CPUs, and its own Gradle home: a Docker volume only this runner's jobs mount
    # (infrastructure/deployment/distribution/README.md), never shared with PR runners. The Prod seal uses 4 workers, no cache.
    gradle_home=/var/cache/stayflow-gradle
    [[ -d $gradle_home && -w $gradle_home ]] \
      || { echo "No writable $gradle_home: provision the signing runner's Gradle volume" >&2; exit 1; }
    export MOBILE_GRADLE_WORKERS=4 GRADLE_USER_HOME=$gradle_home
    bash "$mobile/android.sh" aab
    mkdir -p test-results/release
    install -m 644 "$mobile/android/app/build/outputs/bundle/release/app-release.aab" test-results/release/stayflow-staff.aab
    # Package, versionCode, versionName and the release-key fingerprint, without the key in the checker's environment.
    env -u STAYFLOW_RELEASE_KEYSTORE_BASE64 -u STAYFLOW_RELEASE_PROPERTIES_BASE64 -u GOOGLE_SERVICES_JSON_BASE64 \
      python3 tooling/ci/release/artifacts.py check-aab
    ;;
  cleanup)
    rm -rf app/mobile/android
    ;;
  *) echo 'Usage: aab.sh build|cleanup' >&2; exit 2 ;;
esac
