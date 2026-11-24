"""Blue/green production scripts against a stateful stub docker: deploy, switch, watch rules, notify, reap, logstats.

The stub keeps a tiny world (two color containers, which one nginx really routes to, a fake clock) in WORLD/world.json
and answers exactly the docker calls the scripts make, so the decision table and every failure path run without Docker.
Nothing here starts a real container or touches a real nginx.
"""
import fcntl
import ipaddress
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import textwrap
import time
import unittest

PRODUCTION = Path(__file__).resolve().parents[1]
BACKEND = PRODUCTION / "backend"
NGINX = PRODUCTION / "nginx"
REPOSITORY = "registry.test/stayflow/backend"
OLD = f"{REPOSITORY}@sha256:" + "a" * 64
NEW = f"{REPOSITORY}@sha256:" + "b" * 64
PREFIX = "t"
SECRET = "c" * 64
IPS = {"blue": "10.0.0.1", "green": "10.0.0.2", "prod-nginx": "10.0.0.5"}

DOCKER = textwrap.dedent('''\
    #!/usr/bin/env python3
    import json, os, pathlib, re, sys
    W = pathlib.Path(os.environ["WORLD"])
    P = os.environ["STAYFLOW_BG_PREFIX"]
    args = sys.argv[1:]
    with open(W / "calls.log", "a") as log:
        log.write(" ".join(args) + "\\n")
    world = json.loads((W / "world.json").read_text())
    C, F = world["containers"], world["flags"]
    IPS = {"blue": "10.0.0.1", "green": "10.0.0.2"}

    def save():
        (W / "world.json").write_text(json.dumps(world))

    def countdown(name):
        n = F.get(name, 0)
        if n > 0:
            F[name] = n - 1
            save()
            return True
        return False

    def live_color():
        text = (pathlib.Path(os.environ["STAYFLOW_STATE_DIR"]) / "nginx/upstream.conf").read_text()
        return re.search(r"stayflow_live_backend \\{ default %s-backend-(blue|green):8080" % P, text).group(1)

    def inspect(fmt, name):
        c = C.get(name)
        if c is None:
            sys.exit(1)
        health = c.get("health")
        if "IPAddress" in fmt:
            print(c.get("ip", ""))
        elif ".Config.Image" in fmt:
            print(c.get("image", ""))
        elif fmt == "{{.State.Status}}":
            print(c["status"])
        elif fmt.startswith("{{.State.Status}} {{.RestartCount}}"):
            print(c["status"], c.get("restarts", 0), health or "")
        elif fmt.startswith("{{if .State.Health}}{{.State.Health.Status}}"):
            print(health if health else c["status"])
        elif fmt.startswith("{{.State.Status}}{{if .State.Health}}"):
            print(c["status"] + (" " + health if health else ""))
        elif fmt == "{{.State.Health.Status}}":
            print(health or "")
        else:
            sys.exit(2)

    def flip_live():
        """Somebody (a person) switched the other way between two steps of the script under test."""
        conf = pathlib.Path(os.environ["STAYFLOW_STATE_DIR"]) / "nginx/upstream.conf"
        other = "blue" if live_color() == "green" else "green"
        conf.write_text(re.sub(r"(stayflow_live_backend \{ default %s-backend-)(blue|green)" % P, r"\g<1>" + other,
                               conf.read_text()))
        world["routed"] = other
        save()

    def run_in(name, cmd):
        c = C.get(name)
        if c is None or c["status"] != "running":
            sys.exit(1)
        if F.get("hang"):
            import time
            time.sleep(30)
        if cmd[0] == "curl":
            url = cmd[-1]
            if ":8081/actuator" in url:
                color = name.rsplit("-", 1)[1]
                if countdown("ready_fail_times") or not F.get("ready_" + color, True):
                    F["fails"] = F.get("fails", 0) + 1
                    save()
                    if F.get("flip_at_fail") == F["fails"]:
                        flip_live()
                    sys.exit(22)
            elif ":81/__live" in url:
                if "-D" in cmd:
                    routed = C.get("%s-backend-%s" % (P, world["routed"]))
                    if routed and routed["status"] == "running" and F.get("unreachable") != world["routed"]:
                        print("X-Upstream-Addr: %s:8080" % routed["ip"])
                else:
                    print("502" if countdown("routing_fail_times") else F.get("routing_code", "401"), end="")
            elif ":8082/" in url:
                path = url.split(":8082", 1)[1]
                print(F.get("smoke", {}).get(path, "200" if path.endswith("/ANDROID") else "401"), end="")
            else:
                sys.exit(2)
        elif cmd[0] == "nginx" and cmd[1:3] == ["-c", "/etc/nginx/main/nginx.conf"] and cmd[3] == "-t":
            sys.exit(1 if F.get("nginx_t_fails") else 0)
        elif cmd[0] == "nginx" and cmd[1:3] == ["-c", "/etc/nginx/main/nginx.conf"] and cmd[3] == "-s":
            F["reloads"] = F.get("reloads", 0) + 1
            save()
            if countdown("reload_fail_times") or F.get("fail_reload_at") == F["reloads"]:
                sys.exit(1)
            if not F.get("ignore_reload") and not (F.get("stuck_from_reload") and F["reloads"] >= F["stuck_from_reload"]):
                world["routed"] = live_color()
                save()
        elif cmd[0] == "pg_dump":
            if F.get("dump_fail"):
                print("pg_dump: error: simulated", file=sys.stderr)
                sys.exit(1)
            print("PGDMP-fake")
        elif cmd[0] == "pg_restore":
            sys.stdin.read()
            sys.exit(1 if F.get("restore_list_fail") else 0)
        else:
            sys.exit(2)

    def compose(rest):
        project = rest[rest.index("-p") + 1] if "-p" in rest else ""
        slot = re.search(r"-prod-backend-(blue|green)$", project)
        if not slot or "up" not in rest:
            return
        if F.get("compose_fail"):
            sys.exit(1)
        slot = slot.group(1)
        env_files = [rest[i + 1] for i, a in enumerate(rest) if a == "--env-file"]
        image = next(l[6:] for l in open(env_files[-1]).read().splitlines() if l.startswith("IMAGE="))
        C["%s-backend-%s" % (P, slot)] = {"status": F.get("up_status", {}).get(slot, "running"),
                                         "health": F.get("up_health", {}).get(slot, "healthy"),
                                         "restarts": F.get("up_restarts", {}).get(slot, 0),
                                         "image": image, "ip": IPS[slot]}
        save()

    cmd, rest = args[0], args[1:]
    if cmd == "inspect" and rest[0] == "-f":
        inspect(rest[1], rest[2])
    elif cmd == "image" and rest[0] == "inspect":
        sys.exit(1 if F.get("image_missing") else 0)
    elif cmd == "pull":
        sys.exit(1 if F.get("pull_fail") else 0)
    elif cmd == "exec":
        rest = [a for a in rest if a != "-i"]
        run_in(rest[0], rest[1:])
    elif cmd == "logs":
        if rest[-1] == "%s-nginx" % P:
            print("\\n".join(world["nginx_log"]))
    elif cmd == "stop":
        if rest[-1] in C:
            C[rest[-1]]["status"] = "exited"
            save()
    elif cmd == "rm":
        C.pop(rest[-1], None)
        save()
    elif cmd == "start":
        C[rest[-1]]["status"] = "running"
        save()
    elif cmd == "compose":
        compose(rest)
    else:
        sys.exit(2)
''')

SLEEP = '#!/usr/bin/env bash\nn=${1%%.*}\necho $(( $(cat "$WORLD/clock") + ${n:-0} )) > "$WORLD/clock"\n'
SETSID = '#!/usr/bin/env bash\n[ ! -e "$WORLD/setsid-fail" ] || exit 1\necho "$*" >> "$WORLD/setsid.log"\n'
# No systemd in the tests unless a test asks for it: a real systemd-run on the machine must never start anything.
SYSTEMD_RUN = ('#!/usr/bin/env bash\n[ -e "$WORLD/systemd-ok" ] || exit 1\n'
               'printf \'%s\\n\' "$*" >> "$WORLD/systemd.log"\n')
CURL = ('#!/usr/bin/env bash\necho "$*" > "$WORLD/curl.argv"\ncat > "$WORLD/curl.stdin"\n'
        '[ -z "${CURL_FAILS:-}" ]\n')


def date_stub():
    return f'#!/usr/bin/env bash\nif [ "${{1:-}}" = "+%s" ]; then cat "$WORLD/clock"; else exec {shutil.which("date")} "$@"; fi\n'


def log_line(ts, status, path="/api/x", listener="public", method="GET"):
    return json.dumps({"ts": ts, "status": status, "method": method, "path": path, "rt": 0.01, "us": str(status),
                       "lis": listener})


class Stack(unittest.TestCase):
    """One host: STATE_DIR, a stub PATH and a world with blue (live) and green (spare) both healthy."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.world = self.root / "world"
        self.state = self.root / "state"
        self.bin = self.root / "bin"
        for directory in (self.world, self.state / "nginx", self.bin):
            directory.mkdir(parents=True)
        for name, body in (("docker", DOCKER), ("sleep", SLEEP), ("setsid", SETSID), ("curl", CURL),
                           ("systemd-run", SYSTEMD_RUN), ("date", date_stub())):
            (self.bin / name).write_text(body)
            (self.bin / name).chmod(0o755)
        self.clock = int(time.time())
        (self.world / "clock").write_text(str(self.clock))
        (self.state / ".env").write_text(
            f"BACKEND_IMAGE_REPOSITORY={REPOSITORY}\nPOSTGRES_USER=u\nPOSTGRES_DB=d\nADMIN_EDGE_SECRET={SECRET}\n")
        (self.state / ".env.blue").write_text(f"SLOT=blue\nIMAGE={OLD}\n")
        (self.state / ".env.green").write_text(f"SLOT=green\nIMAGE={OLD}\n")
        self.save_world({
            "containers": {
                f"{PREFIX}-backend-blue": self.container("blue", OLD),
                f"{PREFIX}-backend-green": self.container("green", OLD),
                f"{PREFIX}-nginx": {"status": "running", "ip": "10.0.0.9"},
                f"{PREFIX}-db": {"status": "running", "health": "healthy", "ip": "10.0.0.8"},
                "prod-nginx": {"status": "running", "ip": IPS["prod-nginx"]},
            },
            "flags": {}, "routed": "blue", "nginx_log": [],
        })
        self.write_state("blue", "green")
        (self.world / "calls.log").unlink()      # only what the script under test asks of docker counts

    # --- harness ---------------------------------------------------------------------------------------------------
    @staticmethod
    def container(color, image, health="healthy", status="running"):
        return {"status": status, "health": health, "image": image, "ip": IPS[color]}

    def load_world(self):
        return json.loads((self.world / "world.json").read_text())

    def save_world(self, world):
        (self.world / "world.json").write_text(json.dumps(world))

    def set_flags(self, **flags):
        world = self.load_world()
        world["flags"].update(flags)
        self.save_world(world)

    def set_container(self, color, **fields):
        world = self.load_world()
        world["containers"][f"{PREFIX}-backend-{color}"].update(fields)
        self.save_world(world)

    def drop_container(self, color):
        world = self.load_world()
        del world["containers"][f"{PREFIX}-backend-{color}"]
        self.save_world(world)

    def env(self, **extra):
        env = {"PATH": f"{self.bin}:{os.environ['PATH']}", "HOME": str(self.root), "WORLD": str(self.world),
               "STAYFLOW_STATE_DIR": str(self.state), "STAYFLOW_BG_PREFIX": PREFIX, "BG_NOTIFY_DRY_RUN": "1",
               "STAYFLOW_WATCH_TICK": "10", "STAYFLOW_WATCH_SECONDS": "60", "HEALTH_WAIT_SECONDS": "4", "NO_COLOR": "1"}
        env.update(extra)
        return env

    def run_script(self, name, *args, **extra):
        return subprocess.run(["bash", str(BACKEND / name), *args], env=self.env(**extra), capture_output=True,
                              text=True, stdin=subprocess.DEVNULL, timeout=120)

    def write_state(self, live, idle):
        """The real write_state of lib.sh, so tests read exactly what production would generate."""
        script = f'DIR={BACKEND}; . "$DIR/lib.sh"; write_state {live} {idle}'
        done = subprocess.run(["bash", "-c", script], env=self.env(), capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)

    def upstream(self):
        return (self.state / "nginx/upstream.conf").read_text()

    def live(self):
        for color in ("blue", "green"):
            if f"stayflow_live_backend {{ default {PREFIX}-backend-{color}:8080; }}" in self.upstream():
                return color
        self.fail("no live color in the generated state")

    def calls(self):
        path = self.world / "calls.log"
        return path.read_text().splitlines() if path.exists() else []

    def history(self):
        path = self.state / "history.log"
        return path.read_text() if path.exists() else ""

    def notifications(self):
        path = self.state / "notify.log"
        return path.read_text() if path.exists() else ""

    def watch_state(self):
        path = self.state / "watch.state"
        return dict(l.split("=", 1) for l in path.read_text().splitlines() if "=" in l) if path.exists() else {}

    def start_watch(self, live="green", previous="blue", seconds=60):
        if live == "green":                      # the deploy already switched green live
            self.write_state("green", "blue")
            world = self.load_world()
            world["routed"] = "green"
            self.save_world(world)
        (self.state / "watch.state").write_text(
            f"STATUS=RUNNING\nPID=0\nLIVE={live}\nPREVIOUS={previous}\nSWITCHED_AT={self.clock}\n"
            f"DEADLINE={self.clock + seconds}\nTAG=bbbbbbbbbbbb\nNOTE=started\n")

    def log_requests(self, *lines):
        world = self.load_world()
        world["nginx_log"] = list(lines)
        self.save_world(world)

    def traffic(self, total, status=500, errors=None, **kw):
        """total requests at clock+5; `errors` of them answered `status`, the rest 200."""
        errors = total if errors is None else errors
        return [log_line(self.clock + 5, status if i < errors else 200, **kw) for i in range(total)]


class WriteStateTests(Stack):
    def test_generated_state_names_live_idle_secret_and_the_one_trusted_address(self):
        text = self.upstream()
        self.assertIn(f'map "" $stayflow_live_backend {{ default {PREFIX}-backend-blue:8080; }}', text)
        self.assertIn(f'map "" $stayflow_idle_backend {{ default {PREFIX}-backend-green:8080; }}', text)
        self.assertIn(f'map "" $stayflow_edge_secret {{ default "{SECRET}"; }}', text)
        self.assertIn("geo $remote_addr $stayflow_trusted_edge { default 0; 10.0.0.5 1; }", text)
        self.assertIn("geo $remote_addr $stayflow_trusted_preview { default 0; 127.0.0.1 1; 10.0.0.5 1; }", text)

    def test_missing_edge_trusts_nobody_instead_of_guessing(self):
        world = self.load_world()
        del world["containers"]["prod-nginx"]
        self.save_world(world)
        self.write_state("green", "blue")
        text = self.upstream()
        self.assertIn("geo $remote_addr $stayflow_trusted_edge { default 0;  }", text)
        self.assertNotIn("10.0.0.5", text)
        self.assertEqual(self.live(), "green")

    def test_a_missing_or_short_secret_stops_before_anything_is_written(self):
        before = self.upstream()
        (self.state / ".env").write_text(f"BACKEND_IMAGE_REPOSITORY={REPOSITORY}\nADMIN_EDGE_SECRET=short\n")
        done = subprocess.run(["bash", "-c", f'DIR={BACKEND}; . "$DIR/lib.sh"; write_state green blue'], env=self.env(),
                              capture_output=True, text=True)
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(self.upstream(), before)

    def test_read_live_refuses_to_guess_from_a_damaged_file(self):
        (self.state / "nginx/upstream.conf").write_text("garbage\n")
        done = self.run_script("status.sh")
        self.assertNotEqual(done.returncode, 0)


class SwitchTests(Stack):
    def test_switch_moves_visitors_and_records_it(self):
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.live(), "green")
        self.assertEqual(self.load_world()["routed"], "green")
        self.assertIn("switch   blue", self.history())
        self.assertTrue((self.state / "idle.since").exists())
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-blue"]["status"], "running")

    def test_switch_cancels_the_running_watch_of_the_last_deploy(self):
        (self.state / "watch.state").write_text("STATUS=RUNNING\nPID=0\nLIVE=blue\n")
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 0)
        self.assertEqual(self.watch_state()["STATUS"], "CANCELLED")

    def test_auto_needs_a_reason_and_records_it(self):
        self.assertNotEqual(self.run_script("switch.sh", "--auto").returncode, 0)
        self.assertEqual(self.live(), "blue")
        done = self.run_script("switch.sh", "--auto", "--reason", "5xx too high")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertRegex(self.history(), r"auto-rollback .*ok\s+5xx too high")

    def test_no_terminal_and_no_yes_refuses(self):
        self.assertNotEqual(self.run_script("switch.sh").returncode, 0)
        self.assertEqual(self.live(), "blue")

    def test_refuses_a_spare_that_is_not_healthy_and_changes_nothing(self):
        before = self.upstream()
        for fields in ({"health": "unhealthy"}, {"health": "starting"}, {"status": "exited"}):
            with self.subTest(fields=fields):
                self.set_container("green", **fields)
                self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 1)
                self.assertEqual(self.upstream(), before)
        self.drop_container("green")
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 1)
        self.assertEqual(self.upstream(), before)

    def test_a_reload_that_fails_restores_the_exact_previous_state(self):
        before = self.upstream()
        self.set_flags(reload_fail_times=1)
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1, done.stdout)
        self.assertEqual(self.upstream(), before)
        self.assertEqual(self.load_world()["routed"], "blue")

    def test_nginx_t_failure_restores_the_exact_previous_state(self):
        before = self.upstream()
        self.set_flags(nginx_t_fails=True)
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 1)
        self.assertEqual(self.upstream(), before)

    def test_a_reload_nginx_ignores_is_detected_and_undone(self):
        before = self.upstream()
        self.set_flags(ignore_reload=True)
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 1)
        self.assertEqual(self.upstream(), before)

    def test_visitors_getting_5xx_after_the_switch_restore_the_old_color(self):
        before = self.upstream()
        self.set_flags(routing_code="502")
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1, done.stdout)
        self.assertEqual(self.upstream(), before)
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertIn("FAIL", self.history())

    def test_refuses_when_nginx_really_routes_somewhere_else_than_the_state(self):
        world = self.load_world()
        world["routed"] = "green"        # state says blue, nginx says green
        self.save_world(world)
        before = self.upstream()
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 1)
        self.assertEqual(self.upstream(), before)

    def test_a_live_color_that_hangs_while_docker_still_calls_it_healthy_is_switched_away_from(self):
        # Partitioned or hung: Docker's healthcheck needs ~60s of failures, but nginx already cannot reach it, so
        # nginx cannot name it and visitors get 502. This is exactly when an emergency switch is needed.
        self.set_flags(unreachable="blue", routing_fail_times=1)
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("KHẨN CẤP", done.stdout + done.stderr)
        self.assertEqual(self.live(), "green")
        self.assertEqual(self.load_world()["routed"], "green")

    def test_a_crashed_live_color_is_switched_away_from(self):
        self.set_container("blue", status="exited", health=None)
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.live(), "green")
        self.assertEqual(self.load_world()["routed"], "green")

    def test_an_unnamed_upstream_that_still_answers_visitors_is_never_touched(self):
        # Healthy by Docker AND visitors get real answers, yet nginx names neither color: something else is routing.
        self.set_flags(unreachable="blue")
        before = self.upstream()
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1, done.stdout)
        self.assertIn("Không xác định được nginx", done.stdout + done.stderr)
        self.assertEqual(self.upstream(), before)
        self.assertEqual(self.load_world()["routed"], "blue")

    def test_a_held_lock_exits_75_without_touching_anything(self):
        before = self.upstream()
        with open(self.state / ".deploy.lock", "w") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 75)
        self.assertEqual(self.upstream(), before)


class SwitchTargetTests(Stack):
    """`--to`: the color the caller wants live is checked INSIDE the lock, so a late automatic rollback cannot undo a
    person who already switched."""

    def test_to_the_color_that_is_already_live_does_nothing_and_exits_3(self):
        before = self.upstream()
        done = self.run_script("switch.sh", "--auto", "--to", "blue", "--reason", "late rollback")
        self.assertEqual(done.returncode, 3, done.stdout + done.stderr)
        self.assertEqual(self.upstream(), before)
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertNotIn("auto-rollback", self.history())
        self.assertFalse([c for c in self.calls() if "nginx" in c and "-s" in c], "no reload may happen")

    def test_to_the_other_color_switches_as_usual(self):
        done = self.run_script("switch.sh", "--yes", "--to", "green")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.live(), "green")

    def test_a_color_other_than_blue_or_green_is_refused(self):
        for value in ("red", "", "BLUE"):
            with self.subTest(value=value):
                self.assertNotEqual(self.run_script("switch.sh", "--yes", "--to", value).returncode, 0)
        self.assertEqual(self.live(), "blue")

    def test_a_manual_switch_without_to_keeps_working_both_ways(self):
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 0)
        self.assertEqual(self.live(), "green")
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 0)
        self.assertEqual(self.live(), "blue")


class RestoreTests(Stack):
    """A failed switch puts the old state back, and PROVES nginx went back; if it cannot, it says so loudly."""

    def test_a_restore_that_nginx_really_applied_is_reported_as_done(self):
        self.set_flags(routing_fail_times=1)            # the first visitor probe after the switch fails
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1)
        self.assertIn("Đã trả khách về", done.stdout)
        self.assertNotIn("KHÔNG XÁC NHẬN", done.stdout + done.stderr)
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertEqual(list(self.state.glob(".upstream.*")), [], "the saved copy is removed after a proven restore")

    def test_a_restore_nginx_never_applied_is_a_loud_failure(self):
        # Reload 1 sends visitors to green, a failed probe demands a restore, reload 2 (the restore) is ignored.
        self.set_flags(routing_fail_times=1, stuck_from_reload=2)
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1)
        self.assertIn("KHÔNG XÁC NHẬN", done.stderr)
        self.assertIn("NGHIÊM TRỌNG", self.notifications())
        self.assertIn("KHONG xac nhan", self.history())
        self.assertEqual(self.load_world()["routed"], "green", "the fake nginx really stayed on green")
        self.assertEqual(len(list(self.state.glob(".upstream.*"))), 1, "the copy of the old state is kept for the operator")

    def test_a_restore_whose_reload_fails_is_a_loud_failure_too(self):
        self.set_flags(routing_fail_times=1, fail_reload_at=2)   # reload 2 is the restore's
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1)
        self.assertIn("KHÔNG XÁC NHẬN", done.stderr)
        self.assertIn("NGHIÊM TRỌNG", self.notifications())

    def test_a_restore_after_which_visitors_still_get_errors_is_not_called_proven(self):
        self.set_flags(routing_code="502")              # even the old color answers 5xx: nothing can be proven
        done = self.run_script("switch.sh", "--yes")
        self.assertEqual(done.returncode, 1)
        self.assertIn("KHÔNG XÁC NHẬN", done.stderr)
        self.assertEqual(self.load_world()["routed"], "blue", "the state itself did go back")

    def test_a_bg_deploy_whose_restore_fails_raises_the_alarm(self):
        self.set_flags(routing_fail_times=1, stuck_from_reload=2)
        done = self.run_script("bg.sh", NEW)
        self.assertEqual(done.returncode, 1)
        self.assertIn("NGHIÊM TRỌNG", self.notifications())
        self.assertEqual(self.watch_state(), {})


class DeployWatchStartTests(Stack):
    """After the switch the watch must exist before anything is printed, and survive the caller."""

    def test_an_output_pipe_that_closes_after_the_smoke_test_cannot_stop_the_watch(self):
        process = subprocess.Popen(["bash", str(BACKEND / "bg.sh"), NEW], env=self.env(), stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.addCleanup(process.kill)
        for line in process.stdout:
            if "Smoke qua preview" in line:
                break
        process.stdout.close()                      # the ssh session is gone: every later write hits a closed pipe
        self.assertEqual(process.wait(timeout=60), 0)
        self.assertEqual(self.live(), "green")
        self.assertEqual(self.watch_state()["STATUS"], "RUNNING")
        self.assertIn("watch.sh", (self.world / "setsid.log").read_text())
        self.assertIn("deploy   blue", self.history(), "the work after the switch still ran")

    def test_a_hangup_after_the_switch_cannot_stop_the_watch_either(self):
        process = subprocess.Popen(["bash", str(BACKEND / "bg.sh"), NEW], env=self.env(), stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.addCleanup(process.kill)
        for line in process.stdout:
            if "Smoke qua preview" in line:
                break
        process.send_signal(1)                      # SIGHUP, as sshd sends it when the connection drops
        for _ in process.stdout:
            pass
        process.stdout.close()
        self.assertEqual(process.wait(timeout=60), 0)
        self.assertEqual(self.watch_state()["STATUS"], "RUNNING")

    def test_the_watch_state_is_written_before_the_first_line_after_the_switch(self):
        done = self.run_script("bg.sh", NEW)
        out = done.stdout
        self.assertLess(out.index("Smoke qua preview"), out.index("==> xong"))
        # The watch.log of the launcher proves the order too: setsid ran, and the state was already RUNNING.
        self.assertEqual(self.watch_state()["PREVIOUS"], "blue")

    def test_a_transient_systemd_unit_is_preferred_and_gets_the_environment_it_needs(self):
        (self.world / "systemd-ok").write_text("")
        done = self.run_script("bg.sh", NEW)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        launch = (self.world / "systemd.log").read_text()
        self.assertIn(f"--unit={PREFIX}-bg-watch-{'b' * 12}", launch)
        self.assertIn("--collect", launch)
        self.assertIn(f"--setenv=STAYFLOW_STATE_DIR={self.state}", launch)
        self.assertIn(f"--setenv=STAYFLOW_BG_PREFIX={PREFIX}", launch)
        self.assertTrue(launch.split()[-1].endswith("watch.sh"))
        self.assertFalse((self.world / "setsid.log").exists(), "systemd took it: setsid is only the fallback")

    def test_without_systemd_the_watch_still_starts_through_setsid(self):
        done = self.run_script("bg.sh", NEW)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertFalse((self.world / "systemd.log").exists())
        self.assertIn("watch.sh", (self.world / "setsid.log").read_text())

    def test_a_watch_that_cannot_start_at_all_is_marked_aborted_and_reported(self):
        (self.world / "setsid-fail").write_text("")
        done = self.run_script("bg.sh", NEW)
        self.assertEqual(done.returncode, 0, "visitors are already on the new color: the deploy itself succeeded")
        self.assertEqual(self.watch_state()["STATUS"], "ABORTED")
        self.assertIn("KHÔNG khởi động được watch", self.notifications())

    def test_a_watch_that_never_confirms_it_runs_is_reported(self):
        done = self.run_script("bg.sh", NEW)            # the setsid stub starts nothing, so no PID ever appears
        self.assertEqual(done.returncode, 0)
        self.assertIn("chưa xác nhận đang chạy", self.notifications())


class WatchStateTests(Stack):
    """watch.state is written by three scripts: locked, atomic, and the first verdict stands."""

    def lib(self, code):
        return subprocess.run(["bash", "-c", f'DIR={BACKEND}; . "$DIR/lib.sh"; {code}'], env=self.env(),
                              capture_output=True, text=True)

    def test_put_merges_keys_and_leaves_no_temporary_file(self):
        (self.state / "watch.state").write_text("STATUS=RUNNING\nLIVE=green\nNOTE=a\n")
        self.assertEqual(self.lib('watch_put NOTE=b PID=7').returncode, 0)
        self.assertEqual(self.watch_state(), {"STATUS": "RUNNING", "LIVE": "green", "NOTE": "b", "PID": "7"})
        self.assertEqual(sorted(p.name for p in self.state.glob("watch.state*")), ["watch.state"])

    def test_a_verdict_is_never_overwritten_by_a_late_writer(self):
        (self.state / "watch.state").write_text("STATUS=CANCELLED\nNOTE=person\n")
        done = self.lib('watch_finish STATUS=PASSED NOTE=late')
        self.assertEqual(done.returncode, 3)
        self.assertEqual(self.watch_state(), {"STATUS": "CANCELLED", "NOTE": "person"})

    def test_a_verdict_is_written_while_the_watch_runs(self):
        (self.state / "watch.state").write_text("STATUS=RUNNING\nNOTE=x\n")
        self.assertEqual(self.lib('watch_finish STATUS=PASSED NOTE=ok').returncode, 0)
        self.assertEqual(self.watch_state(), {"STATUS": "PASSED", "NOTE": "ok"})

    def test_parallel_writers_lose_no_key(self):
        keys = [f"K{i}" for i in range(12)]
        procs = [subprocess.Popen(["bash", "-c", f'DIR={BACKEND}; . "$DIR/lib.sh"; watch_put {k}=v'], env=self.env())
                 for k in keys]
        for proc in procs:
            self.assertEqual(proc.wait(timeout=60), 0)
        self.assertEqual(sorted(self.watch_state()), sorted(keys))
        self.assertEqual(sorted(p.name for p in self.state.glob("watch.state*")), ["watch.state"])

    def test_the_generated_nginx_state_is_replaced_atomically_with_mode_0600(self):
        self.write_state("green", "blue")
        self.assertEqual(sorted(p.name for p in (self.state / "nginx").iterdir()), ["upstream.conf"])
        self.assertEqual((self.state / "nginx/upstream.conf").stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.live(), "green")

    def test_a_manual_switch_and_the_watch_finishing_cannot_both_win(self):
        # The watch passes at the same moment a person switches: whichever wrote first stands.
        (self.state / "watch.state").write_text("STATUS=RUNNING\nLIVE=blue\n")
        self.assertEqual(self.run_script("switch.sh", "--yes").returncode, 0)
        self.assertEqual(self.watch_state()["STATUS"], "CANCELLED")
        self.assertEqual(self.lib('watch_finish STATUS=PASSED').returncode, 3)
        self.assertEqual(self.watch_state()["STATUS"], "CANCELLED")


class DockerBoundsTests(Stack):
    def test_a_hanging_docker_exec_is_cut_off(self):
        self.set_flags(hang=True)
        started = time.monotonic()
        done = subprocess.run(["bash", "-c", f'DIR={BACKEND}; . "$DIR/lib.sh"; DOCKER_EXEC_TIMEOUT=1; dexec {PREFIX}-nginx true'],
                              env=self.env(), capture_output=True, text=True, timeout=20)
        self.assertEqual(done.returncode, 124)
        self.assertLess(time.monotonic() - started, 10)

    def test_no_script_runs_a_bare_docker_exec_stop_or_rm(self):
        import re
        bare = re.compile(r"(^|[;&|(]|\s)docker (exec|stop|rm)\b")
        for script in BACKEND.glob("*.sh"):
            if script.name == "lib.sh":
                continue                            # lib.sh holds the bounded helpers (dexec, dstop, drm)
            for number, line in enumerate(script.read_text().splitlines(), 1):
                code = line.split("#", 1)[0]
                if bare.search(code) and "timeout" not in code and "die" not in code:
                    self.fail(f"{script.name}:{number} calls docker without a timeout: {line.strip()}")


class DeployTests(Stack):
    def deploy(self, ref=NEW, **extra):
        return self.run_script("bg.sh", ref, **extra)

    def assert_untouched(self, done):
        """Nothing switched and no color stopped, removed or recreated."""
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(self.live(), "blue")
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertFalse([c for c in self.calls() if c.startswith(("stop ", "rm ")) or " up " in c], self.calls())

    def test_deploys_into_the_spare_keeps_the_old_color_and_starts_the_watch(self):
        done = self.deploy()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        world = self.load_world()
        self.assertEqual(self.live(), "green")
        self.assertEqual(world["routed"], "green")
        self.assertEqual(world["containers"][f"{PREFIX}-backend-green"]["image"], NEW)
        blue = world["containers"][f"{PREFIX}-backend-blue"]
        self.assertEqual((blue["status"], blue["image"]), ("running", OLD))
        self.assertIn(f"IMAGE={NEW}", (self.state / ".env.green").read_text())
        watch = self.watch_state()
        self.assertEqual((watch["STATUS"], watch["LIVE"], watch["PREVIOUS"]), ("RUNNING", "green", "blue"))
        self.assertEqual(int(watch["DEADLINE"]) - int(watch["SWITCHED_AT"]), 60)
        self.assertIn("watch.sh", (self.world / "setsid.log").read_text())
        self.assertIn("deploy   blue", self.history())
        (dump,) = (self.state / "backups").glob("*.dump")
        self.assertTrue(dump.with_name(dump.name + ".sha256").exists())

    def test_the_old_idle_container_is_removed_before_the_new_one_is_created(self):
        self.assertEqual(self.deploy().returncode, 0)
        calls = self.calls()
        removed = calls.index(f"rm -f {PREFIX}-backend-green")
        created = next(i for i, c in enumerate(calls) if c.startswith("compose") and " up " in c)
        self.assertLess(removed, created)

    def test_a_first_deploy_into_a_missing_color_needs_no_removal(self):
        self.drop_container("green")
        self.assertEqual(self.deploy().returncode, 0)
        self.assertNotIn(f"rm -f {PREFIX}-backend-green", self.calls())

    def test_a_bare_digest_is_completed_with_the_repository(self):
        self.assertEqual(self.deploy("sha256:" + "b" * 64).returncode, 0)
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["image"], NEW)

    def test_references_that_are_not_a_whole_digest_of_the_repository_are_refused_first(self):
        for ref in (f"{REPOSITORY}:latest", "other.test/x@sha256:" + "b" * 64, "sha256:" + "b" * 63, "sha256:" + "G" * 64):
            with self.subTest(ref=ref):
                self.assert_untouched(self.deploy(ref))
                self.assertEqual(self.calls(), [])

    def test_a_failing_pull_stops_before_anything_else(self):
        self.set_flags(image_missing=True, pull_fail=True)
        self.assert_untouched(self.deploy())
        self.assertFalse((self.state / "backups").exists())

    def test_backup_failures_stop_the_deploy_before_a_color_is_touched(self):
        for flag in ("dump_fail", "restore_list_fail"):
            with self.subTest(flag=flag):
                self.set_flags(**{flag: True})
                self.assert_untouched(self.deploy())
                self.assertFalse(list((self.state / "backups").glob("*.dump*")), "no dump may be kept")
                self.assertIn("backup", self.notifications())
                self.assertIn("FAIL (backup)", self.history())
                self.set_flags(**{flag: False})

    def test_an_idle_color_that_never_gets_healthy_is_stopped_and_nothing_switches(self):
        self.set_flags(up_health={"green": "unhealthy"})
        done = self.deploy()
        self.assertEqual(done.returncode, 1)
        self.assertEqual(self.live(), "blue")
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "exited")
        self.assertIn("FAIL", self.history())
        self.assertEqual(self.watch_state(), {})

    def test_a_new_color_that_crash_loops_stops_the_wait_early_and_is_shut_down(self):
        # Restarting over and over (the real rehearsal showed "Restarting (1)") never turns healthy: do not sit out the
        # whole wait. A plain unhealthy color is still waited for (test above), so the bound only moves for a crash loop.
        for fields in ({"up_restarts": {"green": 2}, "up_health": {"green": "starting"}},
                       {"up_status": {"green": "exited"}, "up_health": {"green": "starting"}}):
            with self.subTest(fields=fields):
                self.set_flags(**fields)
                done = self.deploy(HEALTH_WAIT_SECONDS="300")
                self.assertEqual(done.returncode, 1)
                self.assertIn("crash-loop", done.stdout + done.stderr)
                self.assertLess(int((self.world / "clock").read_text()) - self.clock, 10,
                                "must not wait for the 300 seconds")
                self.assertEqual(self.live(), "blue")
                self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "exited")
                self.assertIn("crash-loop", self.notifications())
                self.assertEqual(self.watch_state(), {})
                self.set_flags(up_restarts={}, up_status={}, up_health={})
                self.drop_container("green")

    def test_failing_readiness_or_smoke_on_the_new_color_never_reaches_visitors(self):
        for flags in ({"ready_green": False}, {"smoke": {"/api/authentication/me": "500"}},
                      {"smoke": {"/api/configuration/app-updates/public/ANDROID": "404"}}):
            with self.subTest(flags=flags):
                self.set_flags(**flags)
                done = self.deploy()
                self.assertEqual(done.returncode, 1)
                self.assertEqual(self.live(), "blue")
                self.assertEqual(self.load_world()["routed"], "blue")
                self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "exited")
                self.set_flags(ready_green=True, smoke={})
                self.set_container("green", status="running", health="healthy")

    def test_a_switch_that_fails_leaves_visitors_on_the_old_color(self):
        self.set_flags(routing_code="502")
        done = self.deploy()
        self.assertEqual(done.returncode, 1)
        self.assertEqual(self.live(), "blue")
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertEqual(self.watch_state(), {})

    def test_refuses_while_the_live_color_is_unhealthy_or_nginx_disagrees(self):
        self.set_container("blue", health="unhealthy")
        self.assert_untouched(self.deploy())
        self.set_container("blue", health="healthy")
        world = self.load_world()
        world["routed"] = "green"
        self.save_world(world)
        done = self.deploy()
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(self.live(), "blue")

    def test_refuses_while_the_previous_watch_is_alive_and_marks_a_dead_one_aborted(self):
        watcher = self.root / "watch.sh"
        watcher.write_text("#!/bin/sh\nsleep 30\n")
        watcher.chmod(0o755)
        process = subprocess.Popen([str(watcher)])
        self.addCleanup(process.kill)
        (self.state / "watch.state").write_text(f"STATUS=RUNNING\nPID={process.pid}\nDEADLINE={self.clock + 600}\n")
        self.assert_untouched(self.deploy())
        process.kill()
        process.wait()
        done = self.deploy()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.watch_state()["STATUS"], "RUNNING")   # the NEW watch, the old one was marked ABORTED
        self.assertEqual(self.live(), "green")

    def test_a_held_lock_exits_75(self):
        with open(self.state / ".deploy.lock", "w") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            self.assertEqual(self.deploy().returncode, 75)
        self.assertEqual(self.calls(), [])


class WatchTests(Stack):
    """The owner's rules, cumulative since the switch: >= 50 requests and >= 2% 5xx, or 3 failed health checks in a row."""

    def watch(self, **extra):
        return subprocess.run(["bash", str(BACKEND / "watch.sh")], env=self.env(**extra), capture_output=True, text=True,
                              stdin=subprocess.DEVNULL, timeout=120)

    def assert_rolled_back(self, done):
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.watch_state()["STATUS"], "ROLLED_BACK", done.stdout)
        self.assertEqual(self.live(), "blue")
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "running",
                         "the failed color stays up to be investigated")

    def assert_passed(self, done):
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.watch_state()["STATUS"], "PASSED", done.stdout)
        self.assertEqual(self.live(), "green")

    def test_49_requests_all_failing_stay_below_the_floor(self):
        self.start_watch()
        self.log_requests(*self.traffic(49))
        self.assert_passed(self.watch())

    def test_50_requests_with_one_error_is_exactly_two_percent_and_rolls_back(self):
        self.start_watch()
        self.log_requests(*self.traffic(50, errors=1))
        self.assert_rolled_back(self.watch())

    def test_100_requests_with_one_error_is_one_percent_and_stays(self):
        self.start_watch()
        self.log_requests(*self.traffic(100, errors=1))
        self.assert_passed(self.watch())

    def test_bad_gateway_service_unavailable_and_gateway_timeout_count_as_errors(self):
        for status in (500, 502, 503, 504):
            with self.subTest(status=status):
                self.setUp()
                self.start_watch()
                self.log_requests(*self.traffic(50, status=status, errors=1))
                self.assert_rolled_back(self.watch())

    def test_4xx_and_internal_traffic_never_count(self):
        self.start_watch()
        lines = self.traffic(100, status=404) + self.traffic(100, status=401) \
            + self.traffic(200, listener="internal") + self.traffic(200, listener="preview") \
            + self.traffic(200, path="/actuator/health/readiness") + self.traffic(200, path="/__live")
        self.log_requests(*lines)
        self.assert_passed(self.watch())

    def test_requests_before_the_switch_never_count(self):
        self.start_watch()
        self.log_requests(*[log_line(self.clock - 30, 500) for _ in range(500)])
        self.assert_passed(self.watch())

    def test_three_failed_health_checks_in_a_row_roll_back_even_without_traffic(self):
        self.start_watch()
        self.set_flags(ready_green=False)
        self.assert_rolled_back(self.watch())
        self.assertIn("readiness", self.watch_state()["NOTE"])

    def test_two_failed_health_checks_then_a_good_one_reset_the_count(self):
        self.start_watch()
        self.set_flags(ready_fail_times=2)
        self.assert_passed(self.watch())

    def test_the_hour_ends_with_passed_and_a_report(self):
        self.start_watch(seconds=0)
        done = self.watch()
        self.assert_passed(done)
        self.assertIn("Ổn định", self.notifications())

    def test_a_person_switching_by_hand_ends_the_watch_without_a_rollback(self):
        self.start_watch()
        self.write_state("blue", "green")          # somebody switched back: live is no longer the watched color
        self.log_requests(*self.traffic(100))
        done = self.watch()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.watch_state()["STATUS"], "CANCELLED")
        self.assertEqual(self.live(), "blue")

    def test_the_report_carries_the_first_five_errors_and_never_a_query_string_or_token(self):
        self.start_watch()
        lines = [log_line(self.clock + 5 + i, 502, path=f"/api/orders/{i}") for i in range(8)] + self.traffic(60, errors=0)
        self.log_requests(*lines)
        self.assert_rolled_back(self.watch())
        alert = next(l for l in self.notifications().splitlines() if "TỰ ROLLBACK" in l)
        self.assertEqual(alert.count(" 502 GET /api/orders/"), 5)
        self.assertIn("/api/orders/4", alert)
        self.assertNotIn("/api/orders/5", alert)
        self.assertNotIn("?", alert)

    def test_a_person_who_switches_back_first_is_not_undone_by_the_late_rollback(self):
        # The watch has just seen its 3rd failed health check and is about to roll back; in that gap a person switches
        # back to blue. The rollback targets BLUE explicitly, finds it already live and changes nothing.
        self.start_watch()
        self.set_flags(ready_green=False, flip_at_fail=3)
        done = self.watch()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertEqual(self.live(), "blue")
        self.assertEqual(self.load_world()["routed"], "blue", "nothing flipped visitors back to the bad color")
        self.assertNotIn("auto-rollback", self.history())
        self.assertEqual(self.watch_state()["STATUS"], "CANCELLED")
        self.assertIn("chuyển tay trước", self.notifications())

    def test_the_rollback_always_names_the_color_it_returns_to(self):
        self.start_watch()
        self.set_flags(ready_green=False)
        self.assert_rolled_back(self.watch())
        self.assertRegex(self.history(), r"auto-rollback   green .* -> blue")

    def test_a_rollback_that_cannot_switch_is_reported_as_failed(self):
        self.start_watch()
        self.set_container("blue", status="exited")      # the way back is gone
        self.set_flags(ready_green=False)
        done = self.watch()
        self.assertEqual(done.returncode, 1)
        self.assertEqual(self.watch_state()["STATUS"], "ROLLBACK_FAILED")
        self.assertEqual(self.live(), "green")
        self.assertIn("XỬ LÝ TAY", self.notifications())
        self.assertIn("NGHIÊM TRỌNG", self.notifications())
        # The way back never worked: 3 attempts in total, one tick (10s) apart, then the verdict.
        self.assertEqual(done.stdout.count("rollback thất bại (switch.sh exit 1"), 2, done.stdout)
        self.assertGreaterEqual(int((self.world / "clock").read_text()) - self.clock, 20)

    def test_a_rollback_that_fails_once_is_retried_and_succeeds(self):
        self.start_watch()
        self.set_flags(ready_green=False, fail_reload_at=1)     # the first reload hiccups, the restore and retry work
        done = self.watch()
        self.assert_rolled_back(done)
        self.assertIn("rollback thất bại (switch.sh exit 1, lần 1/3), thử lại", done.stdout)
        self.assertEqual(self.history().count("auto-rollback"), 2, "one failed attempt and the one that worked")
        self.assertRegex(self.history(), r"auto-rollback   green .* -> blue .*   ok   ")
        self.assertNotIn("NGHIÊM TRỌNG", self.notifications())

    def test_a_watch_without_a_running_state_does_nothing(self):
        done = self.watch()
        self.assertEqual(done.returncode, 0)
        self.assertEqual(self.calls(), [])


class NotifyTests(Stack):
    TOKEN = "123456:SECRET-token_x"

    def notify(self, *args, **extra):
        return self.run_script("notify.sh", *args, **extra)

    def configure(self):
        with open(self.state / ".env", "a") as env:
            env.write(f"BG_TELEGRAM_BOT_TOKEN={self.TOKEN}\nBG_TELEGRAM_CHAT_ID=-100123\n")

    def test_dry_run_never_calls_the_network(self):
        self.configure()
        self.assertEqual(self.notify("alert", "boom").returncode, 0)
        self.assertFalse((self.world / "curl.argv").exists())
        self.assertIn("dry-run", self.notifications())

    def test_without_config_the_message_stays_in_the_log(self):
        done = self.notify("info", "hello", BG_NOTIFY_DRY_RUN="0")
        self.assertEqual(done.returncode, 0)
        self.assertIn("not-sent", self.notifications())
        self.assertFalse((self.world / "curl.argv").exists())

    def test_the_token_travels_on_stdin_and_never_in_argv_or_the_log(self):
        self.configure()
        done = self.notify("alert", 'line one\nline "two"', BG_NOTIFY_DRY_RUN="0")
        self.assertEqual(done.returncode, 0)
        self.assertNotIn(self.TOKEN, (self.world / "curl.argv").read_text())
        self.assertIn(self.TOKEN, (self.world / "curl.stdin").read_text())
        self.assertNotIn(self.TOKEN, self.notifications())
        self.assertNotIn(self.TOKEN, done.stdout + done.stderr)
        self.assertIn("sent", self.notifications())

    def test_a_failing_send_never_fails_the_caller(self):
        self.configure()
        done = self.notify("alert", "boom", BG_NOTIFY_DRY_RUN="0", CURL_FAILS="1")
        self.assertEqual(done.returncode, 0)
        self.assertIn("send-failed", self.notifications())

    def test_a_malformed_token_is_never_sent_anywhere(self):
        with open(self.state / ".env", "a") as env:
            env.write('BG_TELEGRAM_BOT_TOKEN=bad"; rm -rf\nBG_TELEGRAM_CHAT_ID=1\n')
        self.assertEqual(self.notify("alert", "boom", BG_NOTIFY_DRY_RUN="0").returncode, 0)
        self.assertFalse((self.world / "curl.argv").exists())
        self.assertIn("bad Telegram config", self.notifications())


class ReapTests(Stack):
    def age(self, days):
        (self.state / "idle.since").write_text(str(self.clock - days * 86400))

    def test_stops_a_spare_older_than_the_limit(self):
        self.age(8)
        self.assertEqual(self.run_script("reap.sh").returncode, 0)
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "exited")
        self.assertEqual(self.live(), "blue")
        self.assertIn("reap", self.history())

    def test_keeps_a_younger_spare_and_one_without_a_clock(self):
        self.age(6)
        self.assertEqual(self.run_script("reap.sh").returncode, 0)
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "running")
        (self.state / "idle.since").unlink()
        self.assertEqual(self.run_script("reap.sh").returncode, 0)
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "running")

    def test_keeps_the_only_way_back_while_the_live_color_is_sick_or_a_watch_runs(self):
        self.age(30)
        self.set_container("blue", health="unhealthy")
        self.assertNotEqual(self.run_script("reap.sh").returncode, 0)
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "running")

    def test_the_idle_window_is_tunable_but_never_negative(self):
        self.age(1)
        self.assertEqual(self.run_script("reap.sh", STAYFLOW_IDLE_MAX_DAYS="1").returncode, 0)
        self.assertEqual(self.load_world()["containers"][f"{PREFIX}-backend-green"]["status"], "exited")
        self.assertNotEqual(self.run_script("reap.sh", STAYFLOW_IDLE_MAX_DAYS="-1").returncode, 0)


class StatusTests(Stack):
    def test_healthy_stack_reports_live_and_spare_and_exits_zero(self):
        done = self.run_script("status.sh")
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertRegex(done.stdout, r"LIVE\s+BLUE")
        self.assertRegex(done.stdout, r"IDLE\s+GREEN")

    def test_a_state_that_disagrees_with_nginx_exits_one(self):
        world = self.load_world()
        world["routed"] = "green"
        self.save_world(world)
        done = self.run_script("status.sh")
        self.assertEqual(done.returncode, 1)
        self.assertIn("LỆCH", done.stdout)

    def test_a_sick_live_color_exits_one_and_names_the_way_out(self):
        self.set_container("blue", health="unhealthy")
        done = self.run_script("status.sh")
        self.assertEqual(done.returncode, 1)
        self.assertIn("./switch.sh", done.stdout)


class LogstatsTests(unittest.TestCase):
    def run_stats(self, lines, since=100, limit=5):
        done = subprocess.run(["python3", "-I", str(BACKEND / "logstats.py"), "--since", str(since), "--limit", str(limit)],
                              input="\n".join(lines), capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        return dict(l.split("=", 1) for l in done.stdout.splitlines() if not l.startswith("error=")), \
            [l[6:] for l in done.stdout.splitlines() if l.startswith("error=")]

    def test_counts_visitor_requests_and_5xx_only(self):
        stats, errors = self.run_stats([
            log_line(150, 200), log_line(150, 404), log_line(150, 499), log_line(150, 500), log_line(150, 504),
            log_line(150, 200, listener="trusted"), log_line(150, 500, listener="preview"),
            log_line(150, 500, listener="internal"), log_line(150, 500, path="/actuator/health"),
            log_line(150, 500, path="/__live"), log_line(50, 500), "not json", "{}", '{"ts":"x"}'])
        self.assertEqual(stats, {"total": "6", "errors": "2"})
        self.assertEqual(len(errors), 2)

    def test_lists_only_the_first_n_errors_oldest_first_and_only_whitelisted_fields(self):
        _, errors = self.run_stats([log_line(150 + i, 502, path=f"/api/p{i}") for i in range(9)], limit=3)
        self.assertEqual(len(errors), 3)
        self.assertTrue(errors[0].endswith(" 502 GET /api/p0 502"))
        self.assertTrue(errors[2].endswith(" 502 GET /api/p2 502"))

    def test_control_characters_and_spaces_in_a_path_cannot_forge_another_line(self):
        _, errors = self.run_stats([log_line(150, 500, path="/a b\nerror=forged\tx")])
        self.assertEqual(len(errors), 1)
        self.assertNotIn("\n", errors[0])
        self.assertNotIn(" b", errors[0])


class NginxFilesTests(unittest.TestCase):
    CONF = (NGINX / "conf.d/stayflow.conf").read_text()

    def server(self, port):
        start = self.CONF.index(f"listen {port};")
        end = self.CONF.find("\nserver {", start)
        return self.CONF[start:end if end != -1 else None]

    def test_the_public_listener_always_clears_the_admin_marker(self):
        self.assertIn('set $stayflow_marker "";', self.server(8080))
        self.assertNotIn("$stayflow_edge_secret", self.server(8080))

    def test_only_the_trusted_and_preview_listeners_carry_the_secret_and_only_for_the_edge(self):
        for port, gate in ((8081, "$stayflow_trusted_edge"), (8082, "$stayflow_trusted_preview")):
            with self.subTest(port=port):
                text = self.server(port)
                self.assertIn("set $stayflow_marker $stayflow_edge_secret;", text)
                self.assertIn(f"if ({gate} = 0) {{ return 403; }}", text)

    def test_the_marker_header_is_set_once_at_http_level_so_no_location_drops_the_others(self):
        self.assertEqual(self.CONF.count("proxy_set_header X-StayFlow-Edge"), 1)
        self.assertEqual(self.CONF.count("proxy_set_header X-StayFlow-Edge $stayflow_marker;"), 1)
        self.assertLess(self.CONF.index("proxy_set_header X-StayFlow-Edge"), self.CONF.index("listen 8080;"))

    def test_the_public_client_error_route_caps_its_body_and_still_reaches_the_live_color(self):
        text = self.server(8080)
        start = text.index("location = /api/telemetry/client-errors {")
        route = text[start:text.index("}", start)]
        self.assertIn("client_max_body_size 1k;", route)
        self.assertIn("proxy_pass http://$stayflow_live_backend;", route)
        self.assertNotIn("proxy_set_header", route, "a location that sets a header would drop the shared ones")
        for port in (8081, 8082):
            self.assertNotIn("client_max_body_size 1k", self.server(port))

    def test_the_access_log_holds_no_query_and_masks_guest_codes(self):
        self.assertIn('"path":"$stayflow_log_path"', self.CONF)
        self.assertNotIn("$request_uri", self.CONF)
        self.assertNotIn("$args", self.CONF)
        self.assertIn("checkin-groups|by-code", self.CONF)

    def test_the_tailnet_listeners_reach_only_the_private_nginx_trusted_and_preview_ports(self):
        text = (NGINX / "admin.tailnet.conf").read_text()
        self.assertIn("http://stayflow-nginx:8081", text)
        self.assertIn("http://stayflow-nginx:8082", text)
        self.assertNotIn("stayflow-nginx:8080", text)

    def test_the_public_host_never_serves_the_admin_pages_or_api(self):
        text = (NGINX / "room.diid.vn.conf").read_text()
        for location in ("^~ /console/login/admin", "= /console/admin", "^~ /console/admin/",
                         "^~ /api/notification/admin/"):
            with self.subTest(location=location):
                self.assertIn(f"location {location} {{ return 404; }}", text)

    def test_the_tailnet_host_serves_the_admin_paths(self):
        text = (NGINX / "admin.tailnet.conf").read_text()
        self.assertNotIn("/console/login/admin", text)      # no location of its own: /console/ passes everything
        self.assertNotIn("/console/admin", text)
        self.assertNotIn("notification/admin", text)

    def test_each_color_tells_the_backend_which_color_it_is(self):
        compose = (BACKEND / "docker-compose.app.yml").read_text()
        self.assertIn("STAYFLOW_COLOR: ${SLOT:?SLOT missing}", compose)

    def test_no_edge_or_gateway_config_routes_the_actuator(self):
        configs = [*NGINX.glob("*.conf"), *NGINX.glob("conf.d/*.conf"), *(PRODUCTION / "edge").glob("*.conf")]
        self.assertTrue(configs)
        for config in configs:
            with self.subTest(config=config.name):
                text = config.read_text()
                self.assertNotIn("actuator", text)
                self.assertNotIn("prometheus", text)

    def test_the_main_config_is_mounted_as_a_directory_and_named_once(self):
        compose = (NGINX / "docker-compose.yml").read_text()
        self.assertIn("./main:/etc/nginx/main:ro", compose)
        self.assertNotIn("nginx.conf:/etc/nginx/nginx.conf", compose, "a file bind-mount would keep a stale inode")
        self.assertTrue((NGINX / "main/nginx.conf").is_file())
        lib = (BACKEND / "lib.sh").read_text()
        self.assertIn("NGINX_CONF=/etc/nginx/main/nginx.conf", lib)
        self.assertIn("-c, /etc/nginx/main/nginx.conf", compose)

    def test_the_public_host_sees_the_visitor_behind_cloudflare_not_a_cloudflare_address(self):
        text = (NGINX / "room.diid.vn.conf").read_text()
        public = text[text.index("listen 443 ssl;"):]
        self.assertIn("real_ip_header CF-Connecting-IP;", public)
        trusted = re.findall(r"^\s*set_real_ip_from (\S+);$", public, re.M)
        self.assertGreaterEqual(len(trusted), 20, "Cloudflare publishes 15 IPv4 and 7 IPv6 ranges")
        for network in trusted:
            with self.subTest(network=network):
                parsed = ipaddress.ip_network(network)
                self.assertTrue(parsed.is_global, "only public Cloudflare ranges may set the visitor address")
                self.assertGreaterEqual(parsed.prefixlen, 13 if parsed.version == 4 else 29, "no range may be broad enough to trust a stranger")
        # The backend's X-Real-IP is $remote_addr, which the block above turned into the visitor.
        self.assertIn("proxy_set_header X-Real-IP $remote_addr;", public)
        self.assertEqual(public.count("real_ip_header"), 1)

    def test_the_edge_sends_visitors_to_the_public_listener_only(self):
        text = (NGINX / "room.diid.vn.conf").read_text()
        self.assertIn("http://stayflow-nginx:8080", text)
        self.assertNotIn("stayflow-nginx:8081", text)
        self.assertNotIn("stayflow-nginx:8082", text)


class EdgeCheckTests(unittest.TestCase):
    """edge/check.sh: `nginx -t` of the NEW edge config in a throwaway container, before prod-nginx is recreated."""

    EDGE = PRODUCTION / "edge"
    DOCKER_STUB = textwrap.dedent('''\
        #!/usr/bin/env bash
        echo "$*" >> "$WORLD/docker.log"
        case "$1" in
          inspect) [ ! -e "$WORLD/edge-down" ] || exit 1; echo running ;;
          run)
            shift
            while [ $# -gt 0 ]; do
              if [ "$1" = -v ]; then
                src="${2%%:*}"; dst="${2#*:}"; dst="${dst%%:*}"
                if [[ "$dst" == /etc/nginx/* ]]; then mkdir -p "$WORLD/seen$(dirname "$dst")"; cp -r "$src" "$WORLD/seen$dst"; fi
              fi
              shift
            done
            if [ -e "$WORLD/nginx-refuses" ]; then echo "nginx: [emerg] simulated" >&2; exit 1; fi ;;
        esac
    ''')

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.world, self.host, self.bin = self.root / "world", self.root / "host", self.root / "bin"
        for directory in (self.world, self.host / "conf.d", self.bin):
            directory.mkdir(parents=True)
        (self.bin / "docker").write_text(self.DOCKER_STUB)
        (self.bin / "docker").chmod(0o755)
        (self.host / "conf.d/00-monitoring-log-format.conf").write_text("log_format diid_metrics escape=json '{}';\n")
        (self.host / "conf.d/flow.diid.vn.conf").write_text("# host vhost\n")
        (self.host / "conf.d/room.diid.vn.conf").write_text("# OLD room vhost\n")
        (self.host / ".env").write_text("NGINX_IMAGE=nginx:pinned\n")

    def check(self, *args, **env):
        environment = {"PATH": f"{self.bin}:{os.environ['PATH']}", "WORLD": str(self.world), "HOME": str(self.root)}
        environment.update(env)
        return subprocess.run(["bash", str(self.EDGE / "check.sh"), "--host-dir", str(self.host), *args],
                              env=environment, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=60)

    def docker_log(self):
        path = self.world / "docker.log"
        return path.read_text() if path.exists() else ""

    def test_the_new_config_is_tested_with_the_hosts_files_and_this_releases_vhosts(self):
        done = self.check()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        run = next(l for l in self.docker_log().splitlines() if l.startswith("run "))
        self.assertIn("--network container:prod-nginx", run)
        self.assertTrue(run.endswith("nginx:pinned nginx -t"), run)
        seen = self.world / "seen/etc/nginx"
        room = (seen / "conf.d/room.diid.vn.conf").read_text()
        self.assertEqual(room, (NGINX / "room.diid.vn.conf").read_text(), "the release vhost replaces the host's old one")
        self.assertIn("/console/login/admin", room)
        self.assertTrue((seen / "conf.d/admin.tailnet.conf").is_file())
        self.assertTrue((seen / "conf.d/00-monitoring-log-format.conf").is_file(), "the host's own files stay")
        self.assertTrue((seen / "conf.d/flow.diid.vn.conf").is_file())
        self.assertEqual((seen / "nginx.conf").read_text(), (self.EDGE / "nginx.conf").read_text())
        self.assertEqual((self.host / "conf.d/room.diid.vn.conf").read_text(), "# OLD room vhost\n", "the host is read-only")

    def test_a_host_without_the_metrics_log_format_stops_before_any_container_runs(self):
        (self.host / "conf.d/00-monitoring-log-format.conf").unlink()
        done = self.check()
        self.assertEqual(done.returncode, 2)
        self.assertIn("diid_metrics", done.stderr)
        self.assertNotIn("run ", self.docker_log())

    def test_a_config_nginx_refuses_is_a_failure_that_says_not_to_recreate(self):
        (self.world / "nginx-refuses").write_text("")
        done = self.check()
        self.assertEqual(done.returncode, 1)
        self.assertIn("KHÔNG recreate prod-nginx", done.stderr)

    def test_an_edge_that_is_not_running_still_gets_a_test_and_a_warning(self):
        (self.world / "edge-down").write_text("")
        done = self.check()
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("không chạy", done.stderr)
        self.assertNotIn("--network", self.docker_log())

    def test_a_missing_image_pin_or_host_directory_is_a_prerequisite_error(self):
        (self.host / ".env").unlink()
        self.assertEqual(self.check().returncode, 2)
        self.assertEqual(self.check(NGINX_IMAGE="nginx:from-env").returncode, 0)
        shutil.rmtree(self.host / "conf.d")
        self.assertEqual(self.check().returncode, 2)

    def test_the_script_is_executable(self):
        self.assertTrue(os.access(self.EDGE / "check.sh", os.X_OK))


class FilesTests(unittest.TestCase):
    def test_every_script_runs_except_lib_sh_which_is_only_sourced(self):
        for script in BACKEND.glob("*.sh"):
            with self.subTest(script=script.name):
                self.assertEqual(os.access(script, os.X_OK), script.name != "lib.sh")

    def test_every_script_parses(self):
        for script in BACKEND.glob("*.sh"):
            with self.subTest(script=script.name):
                self.assertEqual(subprocess.run(["bash", "-n", str(script)]).returncode, 0)


if __name__ == "__main__":
    unittest.main()
