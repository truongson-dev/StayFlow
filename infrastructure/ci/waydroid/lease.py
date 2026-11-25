#!/usr/bin/python3
"""Root-owned host controller. No caller-supplied commands, paths or unit names.

The SSH caller holds stdin open and sends a byte every ten seconds. EOF, a lost
heartbeat, a signal or the hard deadline releases the device and the flock.
Install this reviewed file on the host; PR checkouts cannot replace it.
"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import select
import secrets
import signal
import subprocess
import sys
import time

CONTROLLER_SHA = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
USER = "stayflow-waydroid"
ROOT = Path("/var/lib/stayflow-waydroid")
RUNTIME = "/run/stayflow-waydroid"
UNITS = ["stayflow-waydroid-session", "waydroid-container", "stayflow-waydroid-weston",
         "stayflow-waydroid-pulse", "stayflow-waydroid-pipewire"]


def run(*args, check=True):
    return subprocess.run(args, check=check, capture_output=True, text=True, timeout=45)


def unit(name, *args, env=()):
    run("systemd-run", "--quiet", "--collect", "--unit=" + name,
        "--property=TimeoutStopSec=10s", "--property=RuntimeMaxSec=45min",
        "--setenv=XDG_RUNTIME_DIR=" + RUNTIME,
        *("--setenv=" + value for value in env), *args)


def authorize_adb_key(adb_home):
    authorized = ROOT / "user-data/waydroid/data/misc/adb/adb_keys"
    public_key = (adb_home / "adbkey.pub").read_text().strip()
    keys = authorized.read_text().splitlines() if authorized.exists() else []
    if public_key not in keys:
        # The initialized Android data directory exists, but adb_keys may be lost.
        # splitlines + join also separates an existing last key without a newline.
        authorized.write_text("\n".join([*keys, public_key]) + "\n")
        os.chown(authorized, 1000, 2000)
        authorized.chmod(0o640)


def stop(lease_id):
    for name in UNITS:
        run("systemctl", "stop", name, check=False)
    # Keep waiting PR SSH sessions alive. Only device JVM/ADB processes and
    # listeners on the exclusively leased fixture ports belong to this run.
    for name in ("java", "adb"):
        run("pkill", "-KILL", "-u", USER, "-x", name, check=False)
    listeners = run("ss", "-H", "-ltnp", "( sport = :18781 or sport = :18782 )").stdout
    uid = pwd.getpwnam(USER).pw_uid
    for value in set(re.findall(r"pid=(\d+)", listeners)):
        pid = int(value)
        try:
            if Path(f"/proc/{pid}").stat().st_uid == uid:
                os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        except FileNotFoundError:
            pass
    inactive = all(run("systemctl", "is-active", name, check=False).returncode != 0 for name in UNITS)
    ports_released = False
    for _ in range(20):
        ports_released = not run("ss", "-H", "-ltn", "( sport = :5037 or sport = :18781 or sport = :18782 )").stdout.strip()
        if ports_released:
            break
        time.sleep(.1)
    bridge_removed = not Path("/sys/class/net/waydroid0").exists()
    directory = Path("/run/stayflow-waydroid-cleanup")
    directory.mkdir(mode=0o755, exist_ok=True)
    for old in directory.glob("*.json"):
        if old.stat().st_mtime < time.time() - 7 * 86400:
            old.unlink()
    evidence = directory / (lease_id + ".json")
    evidence.write_text(json.dumps({"lease": lease_id, "inactive": inactive and ports_released and bridge_removed,
                                    "unitsInactive": inactive, "portsReleased": ports_released,
                                    "bridgeRemoved": bridge_removed, "at": time.time()}) + "\n")
    evidence.chmod(0o644)


def main():
    if os.geteuid() != 0 or len(sys.argv) != 1:
        raise ValueError("Controller requires root and accepts no arguments")
    ROOT.mkdir(mode=0o700, exist_ok=True)
    account = pwd.getpwnam(USER)
    lock = open(ROOT / "lease.lock", "w")
    # Do not queue an unbounded number of root helpers on a shared device.
    deadline = time.monotonic() + 1800
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if time.monotonic() > deadline:
                raise TimeoutError("Timed out waiting for Waydroid lease")
            ready, _, _ = select.select([sys.stdin], [], [], 1)
            if ready and not os.read(sys.stdin.fileno(), 4096):
                return
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, lambda *_: sys.exit(143))
    lease_id = secrets.token_hex(16)
    owned = False
    try:
        # Never adopt an interactive/manual session.
        if run("systemctl", "is-active", "waydroid-container", check=False).returncode == 0:
            raise RuntimeError("Waydroid is already running outside this lease")
        owned = True
        # Authorize only this host account's ADB public key in the disposable image.
        adb_home = Path(account.pw_dir) / ".android"
        adb_home.mkdir(mode=0o700, exist_ok=True)
        os.chown(adb_home, account.pw_uid, account.pw_gid)
        if not (adb_home / "adbkey.pub").exists():
            run("runuser", "-u", USER, "--", "adb", "keygen", str(adb_home / "adbkey"))
        authorize_adb_key(adb_home)
        Path(RUNTIME).mkdir(mode=0o700, exist_ok=True)
        unit("stayflow-waydroid-weston", "/usr/bin/weston", "--backend=headless", "--renderer=pixman",
             "--width=720", "--height=1280", "--socket=wayland-ci", "--idle-time=0", "--no-config")
        unit("stayflow-waydroid-pipewire", "/usr/bin/pipewire")
        unit("stayflow-waydroid-pulse", "/usr/bin/pipewire-pulse")
        for _ in range(100):
            if Path(RUNTIME, "wayland-ci").exists():
                break
            time.sleep(.1)
        run("systemctl", "start", "waydroid-container")
        unit("stayflow-waydroid-session", "/usr/bin/dbus-run-session", "--", "/usr/bin/waydroid", "show-full-ui",
             env=("WAYLAND_DISPLAY=wayland-ci", "XDG_DATA_HOME=" + str(ROOT / "user-data")))
        serial = None
        for _ in range(120):
            boot = run("waydroid", "shell", "--", "getprop", "sys.boot_completed", check=False)
            ip = run("waydroid", "shell", "--", "ip", "-4", "-o", "addr", "show", "eth0", check=False)
            match = re.search(r"inet (192\.168\.240\.\d+)/", ip.stdout)
            if boot.stdout.strip() == "1" and match:
                serial = match[1] + ":5555"
                break
            time.sleep(1)
        if not serial:
            raise TimeoutError("Android did not boot")
        # adbd is test-only and reachable on the private Waydroid bridge.
        run("waydroid", "shell", "--", "setprop", "service.adb.tcp.port", "5555")
        run("waydroid", "shell", "--", "stop", "adbd")
        run("waydroid", "shell", "--", "start", "adbd")
        for _ in range(30):
            run("runuser", "-u", USER, "--", "adb", "connect", serial, check=False)
            if run("runuser", "-u", USER, "--", "adb", "-s", serial, "get-state", check=False).stdout.strip() == "device":
                break
            time.sleep(1)
        else:
            raise TimeoutError("ADB did not become ready")
        renderer = run("waydroid", "shell", "--", "dumpsys", "SurfaceFlinger").stdout
        def prop(name):
            return run("waydroid", "shell", "--", "getprop", name).stdout.strip()
        version = run("runuser", "-u", USER, "--", "env", "JAVA_HOME=/opt/stayflow-waydroid/java",
                      "MAESTRO_CLI_NO_ANALYTICS=1", "MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true",
                      "/opt/stayflow-waydroid/maestro/bin/maestro", "--version").stdout.strip()
        metadata = {"controllerSha256": CONTROLLER_SHA, "lease": lease_id, "device": serial, "android": prop("ro.build.version.release"),
                    "api": int(prop("ro.build.version.sdk")), "abi": prop("ro.product.cpu.abi"),
                    "waydroid": run("waydroid", "--version").stdout.strip(), "maestro": version, "uid": account.pw_uid,
                    "renderer": next((line.strip() for line in renderer.splitlines() if "GLES:" in line), "unknown")}
        print(json.dumps(metadata), flush=True)
        deadline = time.monotonic() + 2700
        while time.monotonic() < deadline:
            ready, _, _ = select.select([sys.stdin], [], [], 60)
            if not ready or not os.read(sys.stdin.fileno(), 4096):
                break
    finally:
        if owned:
            stop(lease_id)


if __name__ == "__main__":
    main()
