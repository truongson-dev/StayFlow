"""The Grafana blue/green button: the production gate (forced ssh command) and the central gateway module.

The gate runs against the same stateful stub docker as the blue/green script tests, so a real backend/switch.sh runs
underneath: the tests prove the guards give clear reasons first, that the SAME transaction switches (history.log, nginx
state, notification), and that nothing but the exact request shapes is accepted. The central module runs against a fake
Grafana and a fake ssh client; no real network, host or secret is used.
"""
import fcntl
import http.server
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import unittest

from test_bluegreen import BACKEND, PREFIX, PRODUCTION, Stack

MONITORING = PRODUCTION / "monitoring"
GATE = MONITORING / "prod" / "stayflow-bluegreen-gate.sh"
MODULE = MONITORING / "central" / "stayflow_bluegreen.py"


class GateCase(Stack):
    def gate(self, command, **extra):
        settings = {"STAYFLOW_RELEASE_BACKEND_DIR": str(BACKEND), "STAYFLOW_GATE_METRICS": str(self.root / "bluegreen.prom"),
                    "SSH_ORIGINAL_COMMAND": command, **extra}
        env = self.env(**settings)
        done = subprocess.run(["bash", str(GATE)], env=env, capture_output=True, text=True, stdin=subprocess.DEVNULL,
                              timeout=120)
        try:
            answer = json.loads(done.stdout.strip().splitlines()[-1])
        except (IndexError, ValueError):
            self.fail(f"the gate printed no JSON: rc={done.returncode} out={done.stdout!r} err={done.stderr!r}")
        return done, answer

    def journal(self):
        path = self.state / "gate-actions.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def start_live_watch(self):
        """A watch that is really running: STATE says RUNNING and the pid is a process called watch.sh."""
        watcher = self.root / "watch.sh"
        watcher.write_text("#!/bin/sh\nsleep 30\n")
        watcher.chmod(0o755)
        process = subprocess.Popen([str(watcher)])
        self.addCleanup(process.wait)
        self.addCleanup(process.kill)
        (self.state / "watch.state").write_text(
            f"STATUS=RUNNING\nPID={process.pid}\nLIVE=blue\nPREVIOUS=green\nSWITCHED_AT={self.clock}\n"
            f"DEADLINE={self.clock + 600}\nTAG=bbbbbbbbbbbb\nNOTE=started\n")


class RequestShapeTests(GateCase):
    def test_only_the_exact_requests_are_accepted_and_nothing_is_touched_otherwise(self):
        bad = ["", "ls", "rm -rf /", "switch red alice 1", "switch blue alice", "switch blue alice 1 extra",
               "switch blue ali;ce 1", "switch blue $(id) 1", "switch blue alice 1\nstatus", "switch  blue alice 1",
               "switch blue alice x", "switch BLUE alice 1", "check green a/b 1", "status now", "denied alice 1",
               "denied alice 1 Ad min", "switch blue " + "a" * 65 + " 1", "switch blue alice 1234567890"]
        for command in bad:
            with self.subTest(command=command):
                done, answer = self.gate(command)
                self.assertEqual(done.returncode, 2)
                self.assertEqual(answer["result"], "invalid")
        self.assertEqual(self.calls(), [])
        self.assertEqual(self.history(), "")
        self.assertEqual(self.journal(), [])
        self.assertEqual(self.live(), "blue")

    def test_status_is_read_only_and_names_both_colors(self):
        before = self.upstream()
        done, answer = self.gate("status")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual((answer["result"], answer["live"]), ("status", "blue"))
        self.assertEqual(answer["colors"]["blue"]["state"], "healthy")
        self.assertEqual(answer["colors"]["green"]["state"], "healthy")
        self.assertEqual(self.upstream(), before)
        self.assertEqual(self.journal(), [])
        self.assertEqual(self.history(), "")


class SwitchTests(GateCase):
    def test_a_check_changes_nothing_and_says_the_switch_is_possible(self):
        before = self.upstream()
        _, answer = self.gate("check green alice 7")
        self.assertEqual((answer["ok"], answer["result"], answer["code"]), (True, "checked", "ready"))
        self.assertEqual(self.upstream(), before)
        self.assertEqual(self.load_world()["routed"], "blue")
        self.assertEqual(self.history(), "")
        self.assertEqual([e["result"] for e in self.journal()], ["checked"])

    def test_an_admin_switch_runs_switch_sh_and_is_audited_and_announced(self):
        _, answer = self.gate("switch green alice 7")
        self.assertEqual((answer["ok"], answer["result"], answer["from"], answer["to"]), (True, "switched", "blue", "green"))
        self.assertEqual(self.live(), "green")
        self.assertEqual(self.load_world()["routed"], "green")
        history = self.history()
        self.assertRegex(history, r"\tgrafana:alice\tswitch   blue .* -> green .*   ok")       # switch.sh's own line
        self.assertEqual([(e["actor"], e["actor_id"], e["action"], e["result"]) for e in self.journal()],
                         [("alice", "7", "switch", "switched")])
        text = (self.root / "bluegreen.prom").read_text()
        self.assertIn('stayflow_bluegreen_action_seconds{actor="alice",actor_id="7",action="switch",from="blue",to="green",'
                      'result="switched"', text)
        notes = self.notifications()
        self.assertIn("Chuyển màu từ Grafana: alice", notes)
        self.assertIn("blue -> green: THÀNH CÔNG", notes)

    def test_switching_back_after_the_cooldown_works_and_inside_it_is_refused(self):
        self.gate("switch green alice 7")
        _, answer = self.gate("switch blue alice 7")
        self.assertEqual((answer["result"], answer["code"]), ("refused", "cooldown"))
        self.assertEqual(self.live(), "green")
        _, answer = self.gate("switch blue alice 7", STAYFLOW_GATE_COOLDOWN_SECONDS="0")
        self.assertEqual(answer["result"], "switched")
        self.assertEqual(self.live(), "blue")

    def test_refusals_say_why_leave_everything_alone_and_are_audited_with_the_person(self):
        cases = []

        def deploy_lock():
            held = open(self.state / ".deploy.lock", "w")
            fcntl.flock(held, fcntl.LOCK_EX)
            self.addCleanup(held.close)

        cases.append(("deploy_running", deploy_lock))
        cases.append(("watch_running", self.start_live_watch))
        cases.append(("nginx_inconsistent", lambda: self.set_flags(unreachable="blue", ignore_reload=True)))
        cases.append(("target_unhealthy", lambda: self.set_container("green", health="unhealthy")))
        cases.append(("target_unhealthy", lambda: self.set_flags(ready_green=False)))
        for code, arrange in cases:
            with self.subTest(code=code):
                self.setUp()
                arrange()
                before = self.upstream()
                _, answer = self.gate("switch green alice 7")
                self.assertEqual((answer["ok"], answer["result"], answer["code"]), (False, "refused", code), answer)
                self.assertTrue(answer["message"])
                self.assertEqual(self.upstream(), before)
                self.assertIn(f"\tgrafana:alice\tgrafana-switch   blue -> green   REFUSED ({code})", self.history())
                self.assertEqual(self.journal()[-1]["code"], code)
                self.assertIn("TỪ CHỐI", self.notifications())
                self.assertNotIn("switch.sh", " ".join(self.calls()))

    def test_the_color_already_live_is_refused(self):
        _, answer = self.gate("switch blue alice 7")
        self.assertEqual((answer["result"], answer["code"]), ("refused", "already_live"))

    def test_a_watch_whose_process_died_does_not_block_a_manual_switch(self):
        (self.state / "watch.state").write_text(f"STATUS=RUNNING\nPID=999999\nDEADLINE={self.clock + 600}\n")
        _, answer = self.gate("switch green alice 7")
        self.assertEqual(answer["result"], "switched", answer)

    def test_a_switch_that_fails_inside_switch_sh_is_reported_as_failed_with_the_old_state_back(self):
        self.set_flags(nginx_t_fails=True)
        before = self.upstream()
        _, answer = self.gate("switch green alice 7")
        self.assertEqual((answer["ok"], answer["result"], answer["code"]), (False, "failed", "switch_failed"))
        self.assertEqual(self.upstream(), before)
        self.assertIn("THẤT BẠI", self.notifications())

    def test_one_gate_request_at_a_time(self):
        with open(self.state / ".gate.lock", "w") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            _, answer = self.gate("switch green alice 7")
        self.assertEqual((answer["result"], answer["code"]), ("refused", "busy"))
        self.assertEqual(self.live(), "blue")

    def test_a_denied_record_is_audit_only(self):
        before = self.upstream()
        _, answer = self.gate("denied bob 9 Viewer")
        self.assertEqual((answer["result"], answer["code"]), ("denied", "not_admin"))
        self.assertEqual(self.upstream(), before)
        self.assertIn("\tgrafana:bob\tgrafana-switch   DENIED (not_admin)", self.history())
        self.assertEqual(self.journal()[-1]["result"], "denied")
        self.assertEqual(self.calls(), [])


class NotEnabledTests(GateCase):
    def test_a_host_without_blue_green_refuses_with_a_clear_reason_and_reads_nothing_else(self):
        (self.state / "nginx/upstream.conf").unlink()
        for command in ("status", "check green alice 7", "switch green alice 7"):
            with self.subTest(command=command):
                _, answer = self.gate(command)
                self.assertEqual(answer["code"], "not_enabled")
                self.assertIn("Chưa bật blue/green", answer["message"])
                self.assertEqual(answer["result"], "status" if command == "status" else "refused")
        self.assertEqual(self.calls(), [])

    def test_an_old_release_without_the_new_scripts_is_not_enabled_either(self):
        old = self.root / "old-release"
        old.mkdir()
        (old / "lib.sh").write_text("# an old lib.sh\n")
        for name in ("switch.sh", "status.sh"):
            (old / name).write_text("#!/bin/sh\nexit 99\n")
        _, answer = self.gate("switch green alice 7", STAYFLOW_RELEASE_BACKEND_DIR=str(old))
        self.assertEqual(answer["code"], "not_enabled")
        self.assertEqual(self.calls(), [])
        self.assertEqual(self.live(), "blue")


class ScriptTests(unittest.TestCase):
    def test_the_gate_reads_and_writes_no_secret_and_has_no_eval(self):
        text = GATE.read_text()
        for forbidden in ("eval ", "TOKEN", "PASSWORD", ".env\"", "BG_TELEGRAM", "bash -c", "sh -c"):
            self.assertNotIn(forbidden, text)
        subprocess.run(["bash", "-n", str(GATE)], check=True)

    def test_switching_is_delegated_and_not_reimplemented(self):
        text = GATE.read_text()
        self.assertIn('"$DIR/switch.sh" --yes --to "$TO"', text)
        for forbidden in ("write_state", "nginx_reload", "switch_live", "nginx_test"):
            self.assertNotIn(forbidden, text)


# --- central module ---------------------------------------------------------------------------------------------------
def load_module():
    spec = importlib.util.spec_from_file_location("stayflow_bluegreen_under_test", MODULE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def actor_from_user(user, organizations=None):
    """The gateway's own function (action_access.actor_from_user), kept in the same shape."""
    memberships = [o for o in organizations if o.get("orgId") == user.get("orgId")]
    return {"id": user["id"], "login": user["login"], "is_server_admin": user.get("isGrafanaAdmin") is True,
            "org_role": memberships[0].get("role") if len(memberships) == 1 else None}


FAKE_SSH = """#!/usr/bin/env python3
import json, os, sys
open(os.environ["SSH_LOG"], "a").write(json.dumps(sys.argv[1:]) + "\\n")
sys.stdout.write(os.environ.get("SSH_ANSWER", ""))
sys.exit(int(os.environ.get("SSH_RC", "0")))
"""


class CentralCase(unittest.TestCase):
    ORIGIN = "http://grafana.test:13300"

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.base = Path(folder.name)
        self.module = load_module()
        self.module._recent.clear()
        self.users = {"admin-cookie": ({"id": 1, "login": "alice", "orgId": 1}, [{"orgId": 1, "role": "Admin"}]),
                      "viewer-cookie": ({"id": 2, "login": "bob", "orgId": 1}, [{"orgId": 1, "role": "Viewer"}]),
                      "editor-cookie": ({"id": 3, "login": "carol", "orgId": 1}, [{"orgId": 1, "role": "Editor"}]),
                      "super-cookie": ({"id": 4, "login": "dave", "orgId": 1, "isGrafanaAdmin": True},
                                       [{"orgId": 1, "role": "Viewer"}]),
                      "odd-cookie": ({"id": 5, "login": "x;rm -rf", "orgId": 1}, [{"orgId": 1, "role": "Admin"}])}
        users = self.users

        class Grafana(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                found = users.get(self.headers.get("Cookie", "").replace("grafana_session=", ""))
                if not found:
                    self.send_response(401)
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(found[0] if self.path == "/api/user" else found[1]).encode())

        self.grafana = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Grafana)
        threading.Thread(target=self.grafana.serve_forever, daemon=True).start()
        self.addCleanup(self.grafana.server_close)
        self.addCleanup(self.grafana.shutdown)
        ssh = self.base / "ssh"
        ssh.write_text(FAKE_SSH)
        ssh.chmod(0o755)
        self.ssh_log = self.base / "ssh.log"
        os.environ["SSH_LOG"] = str(self.ssh_log)
        self.addCleanup(lambda: [os.environ.pop(k, None) for k in ("SSH_LOG", "SSH_ANSWER", "SSH_RC")])
        (self.base / "bluegreen.json").write_text(json.dumps({
            "origin": self.ORIGIN, "target": "root@prod.test", "key": "/k/key", "known_hosts": "/k/known",
            "ssh": str(ssh), "grafana": f"http://127.0.0.1:{self.grafana.server_port}"}))
        module, base = self.module, self.base

        class Gateway(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                module.serve(self, base, actor_from_user)

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Gateway)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def post(self, path, cookie="admin-cookie", body=None, origin=None, header="1"):
        import urllib.error
        import urllib.request
        headers = {"Origin": origin or self.ORIGIN, "Content-Type": "application/json"}
        if header:
            headers["X-Observe-Action"] = header
        if cookie:
            headers["Cookie"] = "grafana_session=" + cookie
        data = json.dumps({"to": "green"} if body is None else body).encode()
        request = urllib.request.Request(f"http://127.0.0.1:{self.server.server_port}{path}", data=data, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=10) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)

    def answer(self, result, code="ok", message="xong"):
        os.environ["SSH_ANSWER"] = json.dumps({"ok": result in ("checked", "switched"), "result": result, "code": code,
                                               "message": message, "from": "blue", "to": "green"}) + "\n"

    def ssh_calls(self):
        return [json.loads(line) for line in self.ssh_log.read_text().splitlines()] if self.ssh_log.exists() else []

    def audit(self):
        path = self.base / "bluegreen-audit.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


class CentralTests(CentralCase):
    def test_an_admin_switch_sends_one_fixed_request_over_the_dedicated_key(self):
        self.answer("switched", "ok", "Đã chuyển")
        status, body = self.post("/bluegreen/switch")
        self.assertEqual((status, body["result"], body["message"]), (200, "switched", "Đã chuyển"))
        (argv,) = self.ssh_calls()
        self.assertEqual(argv[-2:], ["root@prod.test", "switch green alice 1"])
        self.assertIn("IdentitiesOnly=yes", argv)
        self.assertIn("StrictHostKeyChecking=yes", argv)
        self.assertIn("BatchMode=yes", argv)
        self.assertEqual(argv[argv.index("-i") + 1], "/k/key")
        self.assertEqual([(e["actor"], e["result"], e["to"]) for e in self.audit()], [("alice", "switched", "green")])

    def test_a_server_admin_may_use_it_and_an_organization_admin_too(self):
        self.answer("checked", "ready", "ok")
        self.assertEqual(self.post("/bluegreen/check", cookie="super-cookie")[0], 200)
        self.assertEqual(self.post("/bluegreen/check", cookie="admin-cookie")[0], 200)

    def test_viewers_and_editors_are_refused_and_never_reach_a_switch(self):
        self.answer("denied", "not_admin", "ghi nhận")
        for cookie in ("viewer-cookie", "editor-cookie"):
            for path in ("/bluegreen/check", "/bluegreen/switch"):
                with self.subTest(cookie=cookie, path=path):
                    status, body = self.post(path, cookie=cookie)
                    self.assertEqual((status, body["code"]), (403, "not_admin"))
        for argv in self.ssh_calls():
            self.assertRegex(argv[-1], r"^denied (bob|carol) [23] (Viewer|Editor)$")
        self.assertEqual({e["result"] for e in self.audit()}, {"denied"})

    def test_no_session_a_wrong_origin_or_a_missing_header_are_refused_before_anything_else(self):
        self.assertEqual(self.post("/bluegreen/switch", cookie=None)[0], 403)
        self.assertEqual(self.post("/bluegreen/switch", cookie="unknown-cookie")[0], 401)
        self.assertEqual(self.post("/bluegreen/switch", origin="http://evil.test")[0], 403)
        self.assertEqual(self.post("/bluegreen/switch", header="")[0], 403)
        self.assertEqual(self.ssh_calls(), [])

    def test_only_blue_or_green_and_only_the_to_field(self):
        for body in ({"to": "red"}, {"to": "blue", "x": 1}, {}, {"to": ["blue"]}, {"to": "Blue"}, [], "blue"):
            with self.subTest(body=body):
                self.assertEqual(self.post("/bluegreen/switch", body=body)[0], 400)
        self.assertEqual(self.ssh_calls(), [])

    def test_a_login_that_could_not_travel_safely_is_refused(self):
        status, body = self.post("/bluegreen/switch", cookie="odd-cookie")
        self.assertEqual((status, body["code"]), (400, "bad_login"))
        self.assertEqual(self.ssh_calls(), [])

    def test_production_answers_map_to_http_statuses(self):
        for result, expected in (("refused", 409), ("failed", 500), ("checked", 200)):
            with self.subTest(result=result):
                self.module._recent.clear()
                self.answer(result, "x", "lý do")
                status, body = self.post("/bluegreen/check")
                self.assertEqual(status, expected)
                self.assertEqual(body["message"], "lý do")

    def test_an_unreachable_or_garbled_production_is_a_502_and_never_a_success(self):
        os.environ["SSH_ANSWER"] = "not json\n"
        status, body = self.post("/bluegreen/switch")
        self.assertEqual((status, body["code"]), (502, "unreachable"))
        os.environ["SSH_ANSWER"] = json.dumps({"result": "switched"}) + "\n"           # no message: not a valid answer
        self.module._recent.clear()
        self.assertEqual(self.post("/bluegreen/switch")[0], 502)

    def test_requests_are_rate_limited_per_person(self):
        self.answer("refused", "x", "lý do")
        codes = [self.post("/bluegreen/switch")[0] for _ in range(5)]
        self.assertEqual(codes, [409, 409, 409, 429, 429])

    def test_one_production_request_at_a_time(self):
        self.module._busy.acquire()
        self.addCleanup(self.module._busy.release)
        status, body = self.post("/bluegreen/switch")
        self.assertEqual((status, body["code"]), (409, "busy"))
        self.assertEqual(self.ssh_calls(), [])

    def test_the_audit_holds_no_cookie_and_is_private(self):
        self.answer("switched", "ok", "Đã chuyển")
        self.post("/bluegreen/switch")
        path = self.base / "bluegreen-audit.jsonl"
        self.assertNotIn("grafana_session", path.read_text())
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)


class CentralFilesTests(unittest.TestCase):
    def test_the_example_settings_hold_placeholders_only(self):
        text = (MONITORING / "central" / "bluegreen.json.example").read_text()
        json.loads(text)
        self.assertNotRegex(text, r"\b(?!127\.0\.0\.1\b)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b")
        self.assertNotRegex(text, r"(?i)password|token|secret")

    def test_the_module_never_builds_a_shell_command(self):
        text = MODULE.read_text()
        self.assertNotRegex(text, r"shell\s*=\s*True|os\.system|os\.popen|\beval\(|\bexec\(")
        self.assertIn("subprocess.run(argv", text)


if __name__ == "__main__":
    unittest.main()
