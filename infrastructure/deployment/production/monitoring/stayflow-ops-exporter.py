#!/usr/bin/env python3
"""StayFlow operations metrics for node_exporter's textfile collector. Host-side, read-only, run by a systemd timer.

  stayflow_live_color{color,version,mode} 1        which backend color serves visitors and what runs in it
  stayflow_spare_clock_start_timestamp_seconds     start of the spare color's one-week clock = $STATE_DIR/idle.since:
                                                 the last deploy, switch (rollback) or unretire (blue/green only)
  stayflow_backend_color_state{color,role,state} 1 every color container: role live|idle, state like lib.sh state()
  stayflow_backup_last_success_timestamp_seconds   last successful host backup (GoogleSync / restic run)
  stayflow_backup_last_run_success                 1 when the most recent backup run succeeded, 0 when it did not
  stayflow_ops_exporter_last_success_timestamp_seconds

Sources, all read-only, none of them ours:
  * Live color: $STATE_DIR/nginx/upstream.conf, the file lib.sh (write_state / read_live) generates. Before the cutover
    that file does not exist: the one running stayflow-backend-<color> container is the live one (mode=manual). Two or
    zero running colors without the file is ambiguous, so nothing is exported; the dashboard then says "no data"
    instead of guessing.
  * Version: the first 12 hex characters of the image digest, exactly what lib.sh version() and status.sh print.
  * Backup: the state file of the host backup tool (productserver-backup GoogleSync). We read its run history and
    never write to it or call the tool. Real layout (checked on the host 2026-11-04): top-level "status", "lastRun",
    and "folders"[].{"lastRun","history"[]}; a run has "mode":"run", "status" success|failed|stopped, "exitCode" and
    ISO "startedAt"/"finishedAt". Only a finished run with status "success" counts.
A source that cannot be read leaves its metrics out. Stale data is never replaced by zero.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

STATE_DIR = Path(os.environ.get("STAYFLOW_STATE_DIR", "/srv/stayflow/state"))
PREFIX = os.environ.get("STAYFLOW_BG_PREFIX", "stayflow")
BACKUP_STATE = Path(os.environ.get("STAYFLOW_BACKUP_STATE", "/opt/productserver-backup/runtime/data/gdrive-sync.json"))
OUTPUT = Path(os.environ.get("STAYFLOW_OPS_OUTPUT", "/var/lib/observe-host/metrics/stayflow-ops.prom"))
DOCKER_TIMEOUT = 10
COLORS = ("blue", "green")
MAX_DOCKER_CALLS = len(COLORS)                           # one inspect per color per run, never repeated
LIVE_RE = re.compile(r'^map "" \$stayflow_live_backend \{ default ' + re.escape(PREFIX) + r'-backend-(blue|green):8080; \}', re.M)


def docker_inspect(name):
    """{State.Status, Health, Image} of one container, or None when it does not exist or docker does not answer."""
    fmt = "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}-{{end}} {{.Config.Image}}"
    try:
        result = subprocess.run(["docker", "inspect", "-f", fmt, name], capture_output=True, text=True,
                                timeout=DOCKER_TIMEOUT, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode != 0:
        return None
    parts = result.stdout.split()
    if len(parts) != 3:
        return None
    status, health, image = parts
    return {"status": status, "health": health, "image": image}


def container_state(info):
    """Same vocabulary and rules as lib.sh state(): healthy | starting | unhealthy | stopped | missing."""
    if info is None:
        return "missing"
    if info["status"] != "running":
        return "stopped"
    return {"healthy": "healthy", "starting": "starting"}.get(info["health"], "unhealthy")


def image_version(info):
    """Digest prefix, as lib.sh version(); a tag when the reference has no digest."""
    image = info["image"]
    if "@sha256:" in image:
        return image.split("@sha256:", 1)[1][:12]
    return image.rsplit(":", 1)[-1] if ":" in image.rsplit("/", 1)[-1] else "-"


def read_live(states):
    """(color, mode) or None. mode: bluegreen (state file) | manual (the single running color, before the cutover).
    `states` is {color: docker_inspect(...)}, inspected once by the caller."""
    upstream = STATE_DIR / "nginx" / "upstream.conf"
    try:
        match = LIVE_RE.search(upstream.read_text())
    except OSError:
        match = None
    if match:
        return match.group(1), "bluegreen"
    if upstream.exists():
        return None                                   # a state file we cannot read is not "manual"
    running = [color for color in COLORS if states[color] and states[color]["status"] == "running"]
    return (running[0], "manual") if len(running) == 1 else None


def parse_iso(value):
    """Docker/Node ISO timestamp (…Z, millis) to epoch seconds, or None."""
    from datetime import datetime, timezone
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone(timezone.utc).timestamp()
    except ValueError:
        return None


def backup_times(state):
    """(last success epoch, last run succeeded) from the tool's run history; either can be None."""
    runs = []
    for folder in state.get("folders", []) or []:
        runs += [run for run in folder.get("history", []) or [] if isinstance(run, dict)]
        if isinstance(folder.get("lastRun"), dict):
            runs.append(folder["lastRun"])
    if isinstance(state.get("lastRun"), dict):
        runs.append(state["lastRun"])
    # A real run is mode "run" (or no mode at all); the tool's other modes must never count as a backup.
    runs = [run for run in runs if run.get("mode", "run") == "run"]
    finished = [(parse_iso(run.get("finishedAt")), run.get("status")) for run in runs]
    finished = [(at, status) for at, status in finished if at is not None]
    if not finished:
        return None, None
    successes = [at for at, status in finished if status == "success"]
    latest_status = max(finished)[1]
    return (max(successes) if successes else None), int(latest_status == "success")


def render(now):
    out = []

    def family(name, kind, text):
        out.extend([f"# HELP {name} {text}", f"# TYPE {name} {kind}"])

    states = {color: docker_inspect(f"{PREFIX}-backend-{color}") for color in COLORS}
    live = read_live(states)
    if live:
        color, mode = live
        info = states[color]
        version = image_version(info) if info else "-"
        family("stayflow_live_color", "gauge", "Backend color serving visitors, with the version it runs.")
        out.append(f'stayflow_live_color{{color="{color}",version="{version}",mode="{mode}"}} 1')
        if mode == "bluegreen":
            try:
                since = float((STATE_DIR / "idle.since").read_text().strip())
                family("stayflow_spare_clock_start_timestamp_seconds", "gauge",
                       "Start of the spare color's one-week clock: last deploy, switch or unretire.")
                out.append(f"stayflow_spare_clock_start_timestamp_seconds {since:.0f}")
            except (OSError, ValueError):
                pass
        family("stayflow_backend_color_state", "gauge", "State of each backend color container (1 = this state).")
        for name in COLORS:
            if states[name] is None:
                continue
            role = "live" if name == color else "idle"
            out.append(f'stayflow_backend_color_state{{color="{name}",role="{role}",version="{image_version(states[name])}",'
                       f'state="{container_state(states[name])}"}} 1')

    try:
        success, last_ok = backup_times(json.loads(BACKUP_STATE.read_text()))
    except (OSError, ValueError):
        success = last_ok = None
    if success is not None:
        family("stayflow_backup_last_success_timestamp_seconds", "gauge", "Last successful host backup run.")
        out.append(f"stayflow_backup_last_success_timestamp_seconds {success:.0f}")
    if last_ok is not None:
        family("stayflow_backup_last_run_success", "gauge", "1 when the most recent backup run succeeded.")
        out.append(f"stayflow_backup_last_run_success {last_ok}")

    family("stayflow_ops_exporter_last_success_timestamp_seconds", "gauge", "Last completed run of this exporter.")
    out += [f"stayflow_ops_exporter_last_success_timestamp_seconds {now:.0f}", ""]
    return "\n".join(out)


def write_atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=".stayflow-ops-", dir=path.parent, text=True)
    try:
        os.fchmod(fd, 0o644)
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp_name, path)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)


def main():
    write_atomic(OUTPUT, render(time.time()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
