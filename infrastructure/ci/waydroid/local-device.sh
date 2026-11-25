#!/usr/bin/env bash
# On-demand local device. Software/images must already be installed and initialized.
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Run with sudo; Waydroid requires host container privileges.' >&2; exit 1; }
action=${1:-status}
[[ $# -le 1 && $action =~ ^(start|stop|status)$ ]] || { echo 'Usage: local-device.sh start|stop|status' >&2; exit 2; }
root=/var/lib/stayflow-waydroid-local
runtime=/run/stayflow-dev-waydroid
caller=${SUDO_UID:-0}
install -d -m 700 "$root"
if [[ ! -e /run/lock/stayflow-waydroid-device.lock ]]; then
  install -m 666 /dev/null /run/lock/stayflow-waydroid-device.lock
fi
[[ -f /run/lock/stayflow-waydroid-device.lock && ! -L /run/lock/stayflow-waydroid-device.lock ]]
chown root:root /run/lock/stayflow-waydroid-device.lock
chmod 666 /run/lock/stayflow-waydroid-device.lock
exec 8<>/run/lock/stayflow-waydroid-device.lock
if [[ $action != status ]]; then
  flock -n 8 || { echo 'A local Android test owns the device; stop that test before changing device state.' >&2; exit 1; }
fi
exec 9>"$root/control.lock"
flock -w 30 9
units=(stayflow-dev-waydroid-session waydroid-container stayflow-dev-waydroid-weston stayflow-dev-waydroid-pulse stayflow-dev-waydroid-pipewire)
owned() { [[ -f $root/owner && $(cat "$root/owner") == "$caller" ]]; }
stop_device() {
  for unit in "${units[@]}"; do systemctl stop "$unit" 2>/dev/null || true; done
  for unit in "${units[@]}"; do
    if systemctl is-active --quiet "$unit"; then echo "Cleanup incomplete: $unit is still active" >&2; return 1; fi
  done
  [[ ! -e /sys/class/net/waydroid0 ]] || { echo 'Cleanup incomplete: Waydroid bridge remains' >&2; return 1; }
  rm -f "$root/owner"
}
device_info() {
  timeout 10 waydroid shell -- getprop sys.boot_completed
  timeout 10 waydroid shell -- ip -4 -o addr show eth0
}
if [[ $action == status ]]; then
  systemctl is-active "${units[@]}" || true
  [[ ! -f $root/owner ]] || echo "Owner UID: $(cat "$root/owner")"
  exit 0
fi
if [[ -f $root/owner ]] && ! owned; then
  echo 'This local Android device belongs to another Unix user; wait for them to stop it.' >&2
  exit 1
fi
if [[ $action == stop ]]; then
  owned || { echo 'No device owned by this caller; refusing to stop an unrelated device.' >&2; exit 1; }
  stop_device
  exit 0
fi
if systemctl is-active --quiet waydroid-container; then
  if owned && systemctl is-active --quiet stayflow-dev-waydroid-session; then device_info; exit 0; fi
  echo 'Waydroid is already running outside this local lifecycle.' >&2
  exit 1
fi
test -f /var/lib/waydroid/waydroid.cfg
caller_home=$(getent passwd "$caller" | cut -d: -f6)
test -r "$caller_home/.android/adbkey.pub" || { echo 'Generate your ADB public key first: adb start-server' >&2; exit 1; }
printf '%s\n' "$caller" > "$root/owner"
trap 'code=$?; trap - ERR INT TERM; stop_device || true; exit "$code"' ERR
trap 'trap - ERR INT TERM; stop_device || true; exit 130' INT
trap 'trap - ERR INT TERM; stop_device || true; exit 143' TERM
install -d -m 700 "$runtime" "$root/user-data"
modprobe binder_linux
modprobe nf_tables
modprobe nft_chain_nat
modprobe nft_masq
major=$(weston --version | awk '{split($2,v,"."); print v[1]}')
if (( major < 12 )); then renderer=(--backend=headless-backend.so --use-pixman); else renderer=(--backend=headless --renderer=pixman); fi
unit() {
  local name=$1; shift
  systemd-run --quiet --collect --unit="$name" --property=TimeoutStopSec=10s \
    --property=RuntimeMaxSec=2h --setenv=XDG_RUNTIME_DIR="$runtime" "$@"
}
unit stayflow-dev-waydroid-weston /usr/bin/weston "${renderer[@]}" --width=720 --height=1280 --socket=wayland-ci --idle-time=0 --no-config
unit stayflow-dev-waydroid-pipewire /usr/bin/pipewire
unit stayflow-dev-waydroid-pulse /usr/bin/pipewire-pulse
for ((i=0; i<50; i++)); do [[ ! -S $runtime/wayland-ci ]] || break; sleep .2; done
test -S "$runtime/wayland-ci"
systemctl start waydroid-container
unit stayflow-dev-waydroid-session /usr/bin/env WAYLAND_DISPLAY=wayland-ci XDG_DATA_HOME="$root/user-data" \
  /usr/bin/dbus-run-session -- /usr/bin/waydroid show-full-ui
deadline=$((SECONDS + 180))
while (( SECONDS < deadline )); do
  [[ $(timeout 5 waydroid shell -- getprop sys.boot_completed 2>/dev/null || true) != 1 ]] || break
  sleep 1
done
[[ $(timeout 5 waydroid shell -- getprop sys.boot_completed) == 1 ]]
authorized="$root/user-data/waydroid/data/misc/adb/adb_keys"
if [[ ! -f $authorized ]]; then install -m 640 -o 1000 -g 2000 /dev/null "$authorized"; fi
if ! grep -Fqx -f "$caller_home/.android/adbkey.pub" "$authorized"; then
  cat "$caller_home/.android/adbkey.pub" >> "$authorized"
fi
chown 1000:2000 "$authorized"
chmod 640 "$authorized"
waydroid shell -- setprop service.adb.tcp.port 5555
waydroid shell -- stop adbd
waydroid shell -- start adbd
trap - ERR INT TERM
device_info
