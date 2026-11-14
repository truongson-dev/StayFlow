#!/usr/bin/env bash
set -euo pipefail

mobile_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<'HELP'
Usage: bash android.sh COMMAND [ARGUMENTS]
  apk                       Build ARM64 release APK (embedded JS; no Metro)
  debug                     Build ARM64 debug APK (requires Metro at runtime)
  release                   Build ARM64 release APK (production env; embedded JS)
  release:dev               Build ARM64 release APK with development env (no Metro)
  aab                       Build release AAB for phones (armeabi-v7a, arm64-v8a)
  pair IP:PAIR_PORT          Pair wirelessly; enter the code at the ADB prompt
  install IP:CONNECT_PORT [APK]
                            Install existing APK; defaults to release APK
  deploy IP:CONNECT_PORT     Build release APK, then connect and install

Build: JDK 21 + Android SDK required; no tools are installed automatically.
No reusable Gradle/Kotlin daemon; one worker; default Gradle heap 2 GB; one native (CMake) build at a time.
Overrides: JAVA_HOME, ANDROID_HOME, MOBILE_GRADLE_HEAP (e.g. 1536m),
MOBILE_GRADLE_WORKERS (1, or 4 on the 4-CPU signing runner: heap 4 GB).
Release signing: ~/.stayflow-signing/release.properties (override with STAYFLOW_RELEASE_SIGNING);
release builds fail without it. Keys: storeFile, storePassword, keyAlias, keyPassword.
Development reads /etc/stayflow/mobile.development.env locally. Release env is fetched over SSH from
prod-diid:/etc/stayflow/mobile.production.env before Gradle. Override the SSH alias
with STAYFLOW_PRODUCTION_ENV_HOST. Inline credentials:
STAYFLOW_RELEASE_KEYSTORE_BASE64, STAYFLOW_RELEASE_PROPERTIES_BASE64,
GOOGLE_SERVICES_JSON_BASE64. They are decoded to private temporary files for build.
The selected Firebase JSON is synced into the native project before Gradle starts.
HELP
}

build() {
  local task="$1"
  local artifact="$2"
  shift 2
  local bundle_tasks=()
  if [[ "$task" != ':app:assembleDebug' ]]; then
    # React Native's Gradle inputs omit external env files; refresh embedded Expo config.
    bundle_tasks=(:app:createBundleReleaseJsAndAssets --rerun)
  fi
  export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}"
  export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
  # Fixed profiles: 1 for developer machines, 4 for the signing runner (its container has 4 CPUs and 8 GB).
  local workers=${MOBILE_GRADLE_WORKERS:-1} heap
  case $workers in
    1) heap=${MOBILE_GRADLE_HEAP:-2048m} ;;
    4) heap=${MOBILE_GRADLE_HEAP:-4096m} ;;
    *) printf 'Unsupported MOBILE_GRADLE_WORKERS=%s (1, or 4 on the signing runner)\n' "$workers" >&2; exit 2 ;;
  esac
  if [[ "$task" == ':app:assembleDebug' ]]; then
    export NODE_ENV=development
  else
    export NODE_ENV=production
  fi
  [[ -x "$JAVA_HOME/bin/java" ]] || { printf 'JDK missing: %s\n' "$JAVA_HOME" >&2; exit 1; }
  [[ -d "$ANDROID_HOME/platforms" ]] || { printf 'Android SDK missing: %s\n' "$ANDROID_HOME" >&2; exit 1; }
  [[ -f "$mobile_dir/android/gradlew" ]] || { printf 'Native project missing; run Expo prebuild first.\n' >&2; exit 1; }
  (
    cd "$mobile_dir/android"
    # Kotlin shares the build JVM; the single-use Gradle daemon exits after build.
    node "$mobile_dir/scripts/with-build-env.cjs" ./gradlew "${bundle_tasks[@]}" "$task" "$@" --max-workers="$workers" --no-daemon \
      --init-script "$mobile_dir/scripts/native-build-slot.gradle" \
      -Pkotlin.compiler.execution.strategy=in-process \
      "-Dorg.gradle.jvmargs=-Xmx$heap -XX:MaxMetaspaceSize=768m -XX:ActiveProcessorCount=$(( workers > 2 ? workers : 2 ))" \
      --console=plain
  )
  [[ -s "$mobile_dir/android/$artifact" ]] || { printf 'Expected artifact missing: %s\n' "$artifact" >&2; exit 1; }
  printf '\nArtifact: %s/android/%s\n' "$mobile_dir" "$artifact"
}

require_endpoint() {
  [[ "${1:-}" =~ ^[^[:space:]]+:[0-9]+$ ]] || { printf 'Expected IP:PORT from Wireless debugging.\n' >&2; exit 2; }
  command -v adb >/dev/null || { printf 'adb is not installed or not on PATH.\n' >&2; exit 1; }
}

with_status() (
  local label="$1"
  shift
  local started=$SECONDS
  local status_pid
  printf '[START] %s\n' "$label" >&2
  (
    while sleep 5; do
      printf '[WAIT] %s | %ds elapsed\n' "$label" "$((SECONDS - started))" >&2
    done
  ) &
  status_pid=$!
  trap 'kill "$status_pid" 2>/dev/null || true; wait "$status_pid" 2>/dev/null || true' EXIT
  local result=0
  "$@" || result=$?
  kill "$status_pid" 2>/dev/null || true
  wait "$status_pid" 2>/dev/null || true
  trap - EXIT
  if (( result == 0 )); then
    printf '[DONE] %s | %ds\n' "$label" "$((SECONDS - started))" >&2
  else
    printf '[FAIL] %s | %ds | exit %d\n' "$label" "$((SECONDS - started))" "$result" >&2
  fi
  return "$result"
)

install_apk() {
  local endpoint="$1"
  local apk="${2:-$mobile_dir/android/app/build/outputs/apk/release/app-release.apk}"
  require_endpoint "$endpoint"
  [[ -s "$apk" && "$apk" == *.apk ]] || { printf 'APK missing or invalid: %s\n' "$apk" >&2; exit 1; }
  printf 'Device: %s\nAPK: %s\nSize: %s bytes\n' "$endpoint" "$apk" "$(stat -c %s -- "$apk")"
  with_status 'Connecting to device (20s timeout)' timeout 20s adb connect "$endpoint"
  printf '[CHECK] Checking device authorization (10s timeout)\n' >&2
  [[ "$(timeout 10s adb -s "$endpoint" get-state)" == device ]] || { printf 'Device is not connected. Check Tailscale and Wireless debugging.\n' >&2; exit 1; }
  printf '[INFO] ADB shows transfer percentage in a terminal. After transfer, wait for Android installation Success.\n' >&2
  with_status 'Transferring APK, then installing on Android' adb -s "$endpoint" install --no-streaming -r "$apk"
}

case "${1:-help}" in
  help|--help|-h) usage ;;
  release:dev)
    [[ $# == 1 ]] || { usage >&2; exit 2; }
    # Load dev settings and the selected Compose endpoint, then retain release bundling/signing.
    exec node "$mobile_dir/../../tooling/build/with-development-env.cjs" mobile \
      env STAYFLOW_BUILD_ENV=provided bash "$mobile_dir/android.sh" release
    ;;
  apk|release|debug|aab)
    [[ $# == 1 ]] || { usage >&2; exit 2; }
    case "$1" in
      debug) build :app:assembleDebug app/build/outputs/apk/debug/app-debug.apk -PreactNativeArchitectures=arm64-v8a ;;
      apk|release) build :app:assembleRelease app/build/outputs/apk/release/app-release.apk -PreactNativeArchitectures=arm64-v8a ;;
      # Phones only: Play serves these two to real devices; emulator ABIs (x86, x86_64) are not shipped.
      aab) build :app:bundleRelease app/build/outputs/bundle/release/app-release.aab -PreactNativeArchitectures=armeabi-v7a,arm64-v8a ;;
    esac
    ;;
  pair)
    [[ $# == 2 ]] || { usage >&2; exit 2; }
    require_endpoint "$2"
    adb pair "$2"
    ;;
  install)
    [[ $# == 2 || $# == 3 ]] || { usage >&2; exit 2; }
    install_apk "$2" "${3:-}"
    ;;
  deploy)
    [[ $# == 2 ]] || { usage >&2; exit 2; }
    require_endpoint "$2"
    build :app:assembleRelease app/build/outputs/apk/release/app-release.apk -PreactNativeArchitectures=arm64-v8a
    install_apk "$2"
    ;;
  *) usage >&2; exit 2 ;;
esac
