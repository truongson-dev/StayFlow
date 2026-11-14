#!/usr/bin/env bash
set -euo pipefail

device="${STAYFLOW_REDROID_ADB:-127.0.0.1:15555}"

# The dev build permits cleartext only to 127.0.0.1 (see e2e_network_security.xml).
adb -s "$device" reverse tcp:8081 tcp:8081
adb -s "$device" shell am start \
  -a android.intent.action.VIEW \
  -d 'exp+stayflow://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081' \
  com.diid.stayflow
