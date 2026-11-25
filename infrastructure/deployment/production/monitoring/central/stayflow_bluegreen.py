#!/usr/bin/env python3
"""Grafana blue/green button, central side. Imported by the central Grafana action gateway (gateway.py).

The gateway already owns the pattern this follows: the browser sends the Grafana session cookie, the gateway asks
Grafana itself who that is (/api/user and /api/user/orgs on 127.0.0.1), checks the Origin and X-Observe-Action headers,
and answers JSON. `serve` repeats exactly those steps for the two blue/green routes and adds what a traffic switch needs:

  POST /bluegreen/check    {"to": "blue"|"green"}   dry run of every guard on the production host
  POST /bluegreen/switch   {"to": "blue"|"green"}   asks the production host to run backend/switch.sh --to <color>

  * Only a Grafana Admin (organization role Admin in the current organization, or a Grafana server admin) may use
    either route. Anyone else gets 403 and, best effort, an audit line on the production host. The browser is never
    trusted: hiding the button is cosmetic, this check is the control.
  * The production host is reached with ONE dedicated ssh key whose authorized_keys entry is a forced command (see
    monitoring/prod/stayflow-bluegreen-gate.sh): this module sends a fixed-shape request, never a shell command. The color
    is exactly blue or green; the login is a short plain string. Nothing secret travels in the request or the logs.
  * One production request at a time (a lock) and a per-person rate limit; the production gate adds its own lock and
    cooldown, and backend/switch.sh keeps its own guards and transaction.
  * Every attempt (refused ones too) is appended to bluegreen-audit.jsonl next to the gateway.

Settings are host state in bluegreen.json next to this file (never in git): see bluegreen.json.example.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time
import urllib.error
import urllib.request

PATHS = {"/bluegreen/check": "check", "/bluegreen/switch": "switch"}
COLORS = ("blue", "green")
LOGIN = re.compile(r"[A-Za-z0-9._@+-]{1,64}")
ROLE = re.compile(r"[A-Za-z]{1,16}")
RATE = {"check": (12, 60), "switch": (3, 60)}        # requests, seconds, per Grafana user id
MAX_BODY = 256
AUDIT_FILE = "bluegreen-audit.jsonl"
AUDIT_MAX_BYTES = 2 * 1024 * 1024
STATUS = {"checked": 200, "switched": 200, "refused": 409, "failed": 500}

_busy = threading.Lock()
_recent = {}
_recent_lock = threading.Lock()


class Settings:
    """bluegreen.json: origin (the Grafana URL browsers use), target (user@host), key, known_hosts, optional port/ssh."""

    def __init__(self, base):
        raw = json.loads((Path(base) / "bluegreen.json").read_text())
        self.origin = raw["origin"]
        self.target = raw["target"]
        self.key = raw["key"]
        self.known_hosts = raw["known_hosts"]
        self.port = int(raw.get("port", 22))
        self.ssh = raw.get("ssh", "/usr/bin/ssh")
        self.grafana = raw.get("grafana", "http://127.0.0.1:3310")
        for value in (self.origin, self.target, self.key, self.known_hosts, self.ssh, self.grafana):
            if not isinstance(value, str) or not value:
                raise ValueError("bluegreen.json: a setting is empty")


def is_admin(actor):
    return actor.get("org_role") == "Admin" or actor.get("is_server_admin") is True


def audit(base, actor, ip, action, to, result, code, message):
    path = Path(base) / AUDIT_FILE
    try:
        if path.exists() and path.stat().st_size > AUDIT_MAX_BYTES:
            path.replace(path.with_suffix(".previous.jsonl"))
        event = dict(time=int(time.time()), actor=actor.get("login", "?"), actor_id=actor.get("id"), ip=ip, action=action,
                     to=to, result=result, code=code, detail=str(message)[:200])
        with path.open("a") as f:
            f.write(json.dumps(event, ensure_ascii=False) + "\n")
            f.flush()
            os.fsync(f.fileno())
        path.chmod(0o600)
    except OSError:
        pass                       # an audit that cannot be written never turns a refusal into a switch


def production(settings, request, timeout):
    """One request to the production gate. Returns its JSON answer, or None when it did not answer properly."""
    argv = [settings.ssh, "-p", str(settings.port), "-T", "-i", settings.key,
            "-o", f"UserKnownHostsFile={settings.known_hosts}", "-o", "StrictHostKeyChecking=yes",
            "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=5",
            settings.target, request]
    try:
        done = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, check=False)
        answer = json.loads(done.stdout.strip().splitlines()[-1])
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        return None
    if not isinstance(answer, dict) or answer.get("result") not in STATUS or not isinstance(answer.get("message"), str):
        return None
    return answer


def rate_limited(action, actor_id):
    limit, window = RATE[action]
    now = time.monotonic()
    with _recent_lock:
        stamps = [t for t in _recent.get((action, actor_id), []) if now - t < window]
        if len(stamps) >= limit:
            _recent[(action, actor_id)] = stamps
            return True
        stamps.append(now)
        _recent[(action, actor_id)] = stamps
    return False


def handle(base, settings, path, actor, raw_body, ip):
    """-> (http status, JSON body). `actor` is gateway.actor_from_user(...)."""
    action = PATHS[path]
    login = actor["login"]
    actor_id = actor["id"]
    if not is_admin(actor):
        role = actor.get("org_role") or "none"
        message = f"Tài khoản {login} (vai trò {role}) không phải Admin: không được dùng nút chuyển màu."
        if LOGIN.fullmatch(login) and ROLE.fullmatch(role):
            production(settings, f"denied {login} {actor_id} {role}", 15)
        audit(base, actor, ip, action, "", "denied", "not_admin", message)
        return 403, {"result": "denied", "code": "not_admin", "message": message, "error": message}
    if not LOGIN.fullmatch(login):
        message = "Tên đăng nhập Grafana có ký tự không được hỗ trợ cho thao tác này."
        audit(base, actor, ip, action, "", "refused", "bad_login", message)
        return 400, {"result": "refused", "code": "bad_login", "message": message, "error": message}
    try:
        body = json.loads(raw_body)
        if not isinstance(body, dict) or set(body) != {"to"} or body["to"] not in COLORS:
            raise ValueError
    except ValueError:
        return 400, {"error": "Yêu cầu không hợp lệ", "message": "Yêu cầu không hợp lệ"}
    to = body["to"]
    if rate_limited(action, actor_id):
        message = "Quá nhiều yêu cầu trong 1 phút. Đợi một chút rồi thử lại."
        audit(base, actor, ip, action, to, "refused", "rate_limited", message)
        return 429, {"result": "refused", "code": "rate_limited", "message": message, "error": message}
    if not _busy.acquire(blocking=False):
        message = "Đang xử lý một yêu cầu chuyển màu khác. Đợi nó xong."
        audit(base, actor, ip, action, to, "refused", "busy", message)
        return 409, {"result": "refused", "code": "busy", "message": message, "error": message}
    try:
        answer = production(settings, f"{action} {to} {login} {actor_id}", 170 if action == "switch" else 40)
    finally:
        _busy.release()
    if answer is None:
        message = "Không kết nối được máy chủ production hoặc nó trả lời sai định dạng. Khách KHÔNG bị chuyển bởi nút này; xem status.sh trên máy chủ."
        audit(base, actor, ip, action, to, "failed", "unreachable", message)
        return 502, {"result": "failed", "code": "unreachable", "message": message, "error": message}
    audit(base, actor, ip, action, to, answer["result"], str(answer.get("code", "")), answer["message"])
    body = {"result": answer["result"], "code": answer.get("code", ""), "message": answer["message"],
            "from": answer.get("from", ""), "to": answer.get("to", "")}
    status = STATUS[answer["result"]]
    if status != 200:
        body["error"] = answer["message"]
    return status, body


def serve(handler, base, actor_from_user):
    """Answer one POST for a BaseHTTPRequestHandler: the same identity steps as the gateway's other routes."""
    try:
        try:
            settings = Settings(base)
        except (KeyError, ValueError, TypeError) as e:
            raise OSError("bluegreen.json is incomplete") from e
        if handler.headers.get("Origin") != settings.origin or handler.headers.get("X-Observe-Action") != "1":
            raise PermissionError("Origin/header không hợp lệ")
        cookie = handler.headers.get("Cookie", "")
        if not cookie:
            raise PermissionError("Cần đăng nhập Grafana")

        def get(path):
            request = urllib.request.Request(settings.grafana + path, headers={"Cookie": cookie})
            with urllib.request.urlopen(request, timeout=5) as r:
                return json.load(r)

        actor = actor_from_user(get("/api/user"), get("/api/user/orgs"))
        length = int(handler.headers.get("Content-Length", "0"))
        if not 0 < length < MAX_BODY:
            raise ValueError("Invalid body")
        status, result = handle(base, settings, handler.path, actor, handler.rfile.read(length),
                                handler.headers.get("X-Real-IP", "")[:64])
    except PermissionError as e:
        status, result = 403, {"error": str(e), "message": str(e)}
    except (KeyError, ValueError, TypeError):
        status, result = 400, {"error": "Yêu cầu không hợp lệ", "message": "Yêu cầu không hợp lệ"}
    except urllib.error.HTTPError as e:
        status, result = e.code, {"error": "Phiên Grafana hết hạn hoặc bị từ chối", "message": "Phiên Grafana hết hạn hoặc bị từ chối"}
    except OSError:
        status, result = 502, {"error": "Chưa cấu hình hoặc không kết nối được nút chuyển màu", "message": "Chưa cấu hình hoặc không kết nối được nút chuyển màu"}
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.end_headers()
    handler.wfile.write(json.dumps(result, ensure_ascii=False).encode())
