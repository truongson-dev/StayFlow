#!/usr/bin/env bash
# Executes only inside the disposable native container on the test runner.
set -euo pipefail
frontend=$(pwd)
reports="$frontend/test-results/ci/mobile"
mkdir -p "$reports"
export EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production
# The test APK targets only the disposable fixture; Waydroid is leased after builds.
export EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18781
export EXPO_PUBLIC_CONSOLE_URL=http://127.0.0.1:18782/console
export EXPO_PUBLIC_ACCOMMODATION_ID=dev-hotel-b EXPO_PUBLIC_ACCOMMODATION_NAME='An Nhiên Riverside'
case "${1:-}" in
  build)
    node tooling/verification/mobile/build-test-apk.mjs --build-only
    ;;
  test)
    cd app/mobile/android
    failed=0
    # CI_ANDROID_WORKERS=8 only on the test-server lease (frontend-worker.py); srv keeps 4.
    if [[ ${CI_ANDROID_WORKERS:-} == 8 ]]; then
      workers=8 jvm='-Xmx6144m -XX:MaxMetaspaceSize=1024m -XX:ActiveProcessorCount=8'
    else
      workers=4 jvm='-Xmx3072m -XX:MaxMetaspaceSize=768m -XX:ActiveProcessorCount=4'
    fi
    ./gradlew :app:testReleaseUnitTest --build-cache --no-daemon --max-workers="$workers" \
      -PreactNativeArchitectures=x86_64 -Pkotlin.compiler.execution.strategy=in-process \
      "-Dorg.gradle.jvmargs=$jvm" --console=plain || failed=$?
    mkdir -p "$reports/junit"
    if [[ -d app/build/test-results/testReleaseUnitTest ]]; then
      cp -a app/build/test-results/testReleaseUnitTest/. "$reports/junit/"
    fi
    if [[ -d app/build/reports/tests/testReleaseUnitTest ]]; then
      cp -a app/build/reports/tests/testReleaseUnitTest "$reports/html"
    fi
    python3 "$frontend/tooling/ci/android-report.py" "$reports/junit" || failed=1
    exit "$failed"
    ;;
  *) echo 'Usage: mobile.sh build|test' >&2; exit 2 ;;
esac
