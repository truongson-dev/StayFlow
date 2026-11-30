#!/usr/bin/env bash
# Staging IPA on the Mac runner: Release device build for the fixed staging backend, App Store signed with the
# production certificate/profile of com.diid.stayflow (infrastructure/deployment/distribution/build.py), for TestFlight only.
# CFBundleVersion is IPA_BUILD_NUMBER (artifacts.py ipa_build_number), never a production build number.
set -euo pipefail
cd "$(dirname "$0")/../../.."
case "${1:-}" in
  build)
    : "${EXPO_PUBLIC_API_BASE_URL:?run through artifacts.py run ipa}"
    : "${EXPO_PUBLIC_CONSOLE_URL:?run through artifacts.py run ipa}"
    : "${IPA_BUILD_NUMBER:?run through artifacts.py run ipa}"
    : "${GOOGLE_SERVICES_PLIST_BASE64:?the staging IPA needs Firebase: secret GOOGLE_SERVICES_PLIST_BASE64}"
    [[ $(uname -s) == Darwin ]] || { echo 'IPA requires macOS and Xcode' >&2; exit 1; }
    mobile="$PWD/app/mobile"
    export NODE_ENV=production CI=1 RCT_NO_LAUNCH_PACKAGER=1 NODE_BINARY="$(command -v node)"
    # Firebase (FCM) as infrastructure/deployment/distribution/build.py does: the secret becomes a private file whose path prebuild
    # reads (it copies the file into the iOS project). The encoded value stays in this step's environment, so `unset`
    # only keeps it out of what prebuild, pod install, Xcode and sign-ipa inherit.
    temporary=$(mktemp -d)
    trap 'rm -rf -- "$temporary"' EXIT
    # python3, not base64(1): its decode flag differs across macOS releases; strict like build.py.
    (umask 077 && python3 -c 'import base64, os, sys; sys.stdout.buffer.write(base64.b64decode(os.environ["GOOGLE_SERVICES_PLIST_BASE64"], validate=True))' \
      > "$temporary/GoogleService-Info.plist") \
      || { echo 'GOOGLE_SERVICES_PLIST_BASE64 is not valid base64' >&2; exit 1; }
    export GOOGLE_SERVICES_PLIST="$temporary/GoogleService-Info.plist"
    unset GOOGLE_SERVICES_PLIST_BASE64
    # Dependency and config-plugin code never sees the signing secrets; only sign-ipa reads them.
    env -u IOS_CERTIFICATE_BASE64 -u IOS_CERTIFICATE_PASSWORD -u IOS_PROFILE_BASE64 -u ASC_PRIVATE_KEY \
      bash -c 'cd "$1" && node node_modules/expo/bin/cli prebuild --platform ios --no-install --clean' _ "$mobile"
    plist="$mobile/ios/StayFlow/Info.plist"
    [[ -f $plist ]] || { echo 'Expo did not create ios/StayFlow/Info.plist' >&2; exit 1; }
    /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $IPA_BUILD_NUMBER" "$plist"
    # pod install, App Store export and the identity check (bundle id, version, build number).
    python3 tooling/ci/release/artifacts.py sign-ipa
    ;;
  cleanup)
    rm -rf app/mobile/ios
    ;;
  *) echo 'Usage: ipa.sh build|cleanup' >&2; exit 2 ;;
esac
