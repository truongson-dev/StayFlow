#!/usr/bin/env bash
# Explicit one-time host provisioning; never invoked from a PR job.
# Usage: provision.sh /reviewed/lease.py /existing/maestro /existing/java < public-key
set -euo pipefail
[[ $EUID == 0 && $# == 3 ]]
controller=$(realpath "$1")
maestro=$(realpath "$2")
java=$(realpath "$3")
test -x "$maestro/bin/maestro"
test -x "$java/bin/java"
command -v waydroid >/dev/null
command -v weston >/dev/null
command -v sudo >/dev/null
IFS= read -r public_key
[[ $public_key =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]]
id stayflow-waydroid >/dev/null 2>&1 || useradd --create-home --shell /bin/bash stayflow-waydroid
install -d -m 755 /opt/stayflow-waydroid /usr/local/libexec
if [[ ! -d /opt/stayflow-waydroid/maestro ]]; then cp -a "$maestro" /opt/stayflow-waydroid/maestro; fi
if [[ ! -d /opt/stayflow-waydroid/java ]]; then cp -a "$java" /opt/stayflow-waydroid/java; fi
chmod -R a+rX /opt/stayflow-waydroid
install -o root -g root -m 755 "$controller" /usr/local/libexec/stayflow-waydroid-lease
install -d -o root -g root -m 700 /var/lib/stayflow-waydroid
install -d -o stayflow-waydroid -g stayflow-waydroid -m 700 /home/stayflow-waydroid/.ssh
# Only the two loopback fixture forwards; no agent, X11 or PTY forwarding.
printf 'no-agent-forwarding,no-X11-forwarding,no-pty,permitlisten="127.0.0.1:18781",permitlisten="127.0.0.1:18782",permitopen="127.0.0.1:18781",permitopen="127.0.0.1:18782" %s\n' "$public_key" > /home/stayflow-waydroid/.ssh/authorized_keys
chown stayflow-waydroid:stayflow-waydroid /home/stayflow-waydroid/.ssh/authorized_keys
chmod 600 /home/stayflow-waydroid/.ssh/authorized_keys
printf 'stayflow-waydroid ALL=(root) NOPASSWD: /usr/local/libexec/stayflow-waydroid-lease ""\n' > /etc/sudoers.d/stayflow-waydroid
chmod 440 /etc/sudoers.d/stayflow-waydroid
visudo -cf /etc/sudoers.d/stayflow-waydroid
