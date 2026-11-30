# Waydroid device host

Headless Android device on the service server (`srv`) that CI leases for the Vietnamese Android journeys, plus a local helper for the development server. Maintained by whoever operates the CI hosts.

## Overview

- The `stayflow-heavy` job builds the APK and backend in rootless Docker, then leases one device after the browser fixtures finish. Maestro runs as the `stayflow-waydroid` account, which has no production Docker access.
- Only the installed root-owned controller (`lease.py`) starts and stops the fixed Waydroid units. A PR job cannot replace it; pushing a PR never installs privileged host code.
- Software rendering only (Weston headless/pixman); no KVM or hardware GPU. Runner registration, labels and capacity are unchanged.
- Scope is functional staff UI E2E. FCM transport, physical camera and microphone, and OEM background behavior need a real device. The suite inventory is in [mobile verification](../../../frontend/tooling/verification/mobile/README.md).

```text
 stayflow-heavy job --SSH (fixture forwards 18781/18782)--> srv: stayflow-waydroid account
                                                              |  sudo (no args)
                                                              v
                                   /usr/local/libexec/stayflow-waydroid-lease  (root, 0755)
                                                              |
                                   weston / pipewire / pulse / container / session units
```

## Getting started

Prerequisites on the device host: Waydroid 1.6.2 (Android 13, API 33, x86_64 image), Weston headless/pixman, Binder, ADB, PipeWire, sudo, Maestro 2.10.0 and Java 21. `provision.sh` copies existing tools; it does not download or upgrade packages.

From a reviewed checkout, as root on the device host:

```sh
bash infrastructure/ci/waydroid/provision.sh infrastructure/ci/waydroid/lease.py /existing/maestro /existing/java < dedicated-key.pub
```

- Keep the initialized Android user data at `/var/lib/stayflow-waydroid/user-data/waydroid/data`. Before boot the controller adds the dedicated account's ADB public key to `data/misc/adb/adb_keys`, keeping existing keys, owner `1000:2000`, mode `0640`.
- Tools live under `/opt/stayflow-waydroid/{maestro,java}`; the controller is `/usr/local/libexec/stayflow-waydroid-lease`, and its sudo rule allows no arguments.

Repository configuration (never credentials in Git):

| Setting | Meaning |
| --- | --- |
| Variable `WAYDROID_HOST` | SSH address of the provisioned host |
| Variable `WAYDROID_KNOWN_HOSTS` | Verified SSH host public key line; strict checking stays on |
| Secret `WAYDROID_SSH_KEY` | Dedicated `stayflow-waydroid` private key, never a root or admin key |

Only same-repository reviewed PRs receive the credential. A missing credential fails the required suite; it is never marked skipped or passed. The SSH account permits only the two loopback fixture forwards, with agent, X11 and PTY forwarding disabled.

## Commands

Update only the controller after review, when no CI lease owns the device, from a reviewed checkout on `srv` (not from a PR job):

```sh
sudo install -o root -g root -m 0755 infrastructure/ci/waydroid/lease.py /usr/local/libexec/stayflow-waydroid-lease
sha256sum infrastructure/ci/waydroid/lease.py /usr/local/libexec/stayflow-waydroid-lease   # the two hashes must match
```

CI requires the installed controller's SHA-256 to match the repository file and records it in runtime evidence. No provisioning rerun or restart is needed.

Offline regression of key preservation, idempotence, mode and the ownership call (starts no Android):

```sh
python3 -B -m unittest discover -s infrastructure/ci/tests -p test_waydroid_lease.py
```

Local development server (same images as CI; Weston 9 headless and SwiftShader; does not touch the CI controller or register a runner):

```sh
adb start-server
sudo bash infrastructure/ci/waydroid/local-device.sh start
adb connect <address printed by start>:5555
export MOBILE_E2E_HOST=local MOBILE_E2E_DEVICE=<address>:5555
export MOBILE_E2E_MAESTRO="$HOME/.local/share/stayflow-waydroid/maestro/bin/maestro"
export MOBILE_E2E_JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
export JAVA_HOME="$MOBILE_E2E_JAVA_HOME" ANDROID_HOME="$HOME/Android/Sdk" ANDROID_SDK_ROOT="$HOME/Android/Sdk"
# from frontend/:
node tooling/verification/mobile/run-ci.mjs
# from the repository root after the test exits:
sudo bash infrastructure/ci/waydroid/local-device.sh stop
```

`local-device.sh status` shows the units.

## Project structure

```text
lease.py          # root-owned controller installed on srv: lease, heartbeat, cleanup
provision.sh      # one-time host setup from a reviewed checkout
local-device.sh   # start | stop | status for the development server
```

## Conventions

### Lease lifetime

- `lease.py` takes an exclusive flock (waits up to 30 minutes) and refuses to adopt a manually started device. It starts compositor, audio, container and session, waits for Android and ADB, then returns the serial and runtime identity.
- The CI client sends a heartbeat every 10 seconds. EOF, a signal, 60 seconds without a heartbeat, or the 45-minute deadline stops the fixed units, ends the account's device JVM, ADB and forwarding processes and releases the lock. Unit runtime deadlines add a second bound.
- Do not start a second manual device while CI owns a lease. Builds and checks of other PRs stay concurrent.

### Test run and evidence

- All six Vietnamese flows run for PRs and releases regardless of browser smoke or full selection, with fresh PostgreSQL, Mailpit, LiveKit and backend fixtures disposed afterwards. SSH forwards remote loopback 18781 and 18782 to the owning job; ADB reverse exposes only the test API. Device results are never reused from caches.
- The `frontend-e2e` artifact (kept 7 days) holds `waydroid/vi` JUnit, screenshots, flow logs and database assertions, plus `matrix.json`, `runtime.json`, `apk.json`, `lease.json` and `cleanup.json`. The last two must match the current lease and confirm stopped units, released ADB and tunnel ports and a removed Waydroid bridge. Logs may contain only disposable fixture passwords and OTPs.
- Investigate with `journalctl -u stayflow-waydroid-session` and the `stayflow-waydroid-{weston,pipewire,pulse}` units; each release is recorded for 7 days in `/run/stayflow-waydroid-cleanup/<lease-id>.json`.

### Local device

- Start, stop and local test entrypoints share `/run/lock/stayflow-waydroid-device.lock`; a busy device fails instead of replacing another test's APK. The root helper records the starting UID and refuses another user's stop.
- Device data is root-owned under `/var/lib/stayflow-waydroid-local/user-data`; each locale resets the app and uses fresh fixtures. Images stay installed after stopping.
- Binder and nftables modules are declared in `/etc/modules-load.d/stayflow-waydroid.conf`. Waydroid's network helper uses native nftables with private `stayflow_waydroid` tables, preserving Docker's tables and the iptables alternatives; a local `dpkg-divert` keeps the reviewed helper across reinstalls (vendor file `waydroid-net.sh.distrib`). Base images are in `/var/lib/waydroid/images`, exposed at `/etc/waydroid-extra/images`. Automatic container startup is disabled.

## Related

- [CI runner](../runner/README.md), including the persistent Android device on the test worker
- [CI guide](../../../.github/README.md)
- [Mobile verification](../../../frontend/tooling/verification/mobile/README.md)
