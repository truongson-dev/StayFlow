#!/usr/bin/env python3
"""Scrape relay for the StayFlow backend's Prometheus endpoint (/actuator/prometheus on the management port 8081).

Why a relay: the management port is private (docker network only, never published, never routed by an nginx), and the
central Prometheus on srv reaches prod only through one SSH port forward per target. One forward (this relay) therefore
carries BOTH colors, whichever exist, with no config change when blue/green switches.

  GET /metrics   ->  for every color that exists on the network: that backend's metrics, plus
                       stayflow_backend_scrape_up{color}                1 = answered 200, 0 = exists but did not answer
                       stayflow_backend_scrape_duration_seconds{color}
                       stayflow_backend_scrape_bytes{color}
  anything else  ->  404

A color exists when its container name resolves through Docker's DNS (a stopped or absent container does not), so a
color that was never deployed produces no series at all instead of a permanent "down". A running 0.1.12 backend has no
prometheus endpoint: it answers 404, and the color shows scrape_up 0 until the first 0.1.13 deploy.

The relay owns the `color` label: it is set from the container that answered, replacing whatever the backend sent
(STAYFLOW_COLOR unset would otherwise tag both colors "none" and make their samples collide). Nothing is cached, so a
dead backend never leaves stale numbers behind. It forwards no request data (the upstream list and path are constants),
keeps no state, and runs read-only with no capabilities.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import http.client
import os
import re
import socket
import sys
import time

PREFIX = os.environ.get("STAYFLOW_BG_PREFIX", "stayflow")
COLORS = ("blue", "green")
MANAGEMENT_PORT = int(os.environ.get("STAYFLOW_MANAGEMENT_PORT", "8081"))
PATH = "/actuator/prometheus"
LISTEN = (os.environ.get("STAYFLOW_RELAY_BIND", "0.0.0.0"), int(os.environ.get("STAYFLOW_RELAY_PORT", "9188")))
TIMEOUT = 5.0                                     # per upstream; the two colors are asked one after the other
MAX_BYTES = 16 * 1024 * 1024                      # a payload past this is a fault, not metrics
NAME_RE = re.compile(r"[A-Za-z_:][A-Za-z0-9_:]*")


def host_of(color):
    return f"{PREFIX}-backend-{color}"


def exists(host):
    """True when Docker's DNS knows the container. Any other resolver failure counts as present: a flaky lookup must not
    hide a color that is actually running."""
    try:
        socket.getaddrinfo(host, MANAGEMENT_PORT, type=socket.SOCK_STREAM)
        return True
    except socket.gaierror as error:
        return error.errno not in (socket.EAI_NONAME, getattr(socket, "EAI_NODATA", socket.EAI_NONAME))
    except OSError:
        return True


def fetch(host):
    """(status, body) of the endpoint, or (None, b"") when nothing answered."""
    connection = http.client.HTTPConnection(host, MANAGEMENT_PORT, timeout=TIMEOUT)
    try:
        connection.request("GET", PATH, headers={"Accept": "text/plain;version=0.0.4", "Connection": "close"})
        response = connection.getresponse()
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            return None, b""
        return response.status, body
    except (OSError, http.client.HTTPException):
        return None, b""
    finally:
        connection.close()


def with_color(line, color):
    """One sample line with its `color` label set to `color` (replacing any existing one). Anything that is not a
    well-formed `name[{labels}] value [timestamp]` line is returned unchanged."""
    match = NAME_RE.match(line)
    if not match:
        return line
    name, rest = match.group(0), line[match.end():]
    pairs = []
    if rest.startswith("{"):
        index = 1
        while index < len(rest) and rest[index] != "}":
            if rest[index] in " ,":
                index += 1
                continue
            label = re.match(r'([A-Za-z_][A-Za-z0-9_]*)="', rest[index:])
            if not label:
                return line
            start = index + label.end()
            end = start
            while end < len(rest) and rest[end] != '"':
                end += 2 if rest[end] == "\\" else 1
            if end >= len(rest):
                return line
            if label.group(1) != "color":
                pairs.append(rest[index:end + 1])
            index = end + 1
        if index >= len(rest):
            return line
        rest = rest[index + 1:]
    if not rest.startswith(" "):
        return line
    pairs.append(f'color="{color}"')
    return f"{name}{{{','.join(pairs)}}}{rest}"


def tagged(body, color, seen):
    """The payload with every sample tagged by `color`; # HELP and # TYPE lines already printed for another color are
    dropped so each family is declared once."""
    out = []
    for line in body.decode("utf-8", "replace").splitlines():
        if not line.strip():
            continue
        if line.startswith("#"):
            parts = line.split(None, 3)
            if len(parts) >= 3 and parts[1] in ("HELP", "TYPE"):
                key = (parts[1], parts[2])
                if key in seen:
                    continue
                seen.add(key)
            out.append(line)
        else:
            out.append(with_color(line, color))
    return out


def render():
    meta = ["# HELP stayflow_backend_scrape_up 1 when the backend color answered its prometheus endpoint with 200.",
            "# TYPE stayflow_backend_scrape_up gauge",
            "# HELP stayflow_backend_scrape_duration_seconds Time the relay waited for the backend color.",
            "# TYPE stayflow_backend_scrape_duration_seconds gauge",
            "# HELP stayflow_backend_scrape_bytes Size of the payload the backend color returned.",
            "# TYPE stayflow_backend_scrape_bytes gauge"]
    samples, seen = [], set()
    for color in COLORS:
        host = host_of(color)
        if not exists(host):
            continue
        started = time.monotonic()
        status, body = fetch(host)
        took = time.monotonic() - started
        ok = status == 200
        meta += [f'stayflow_backend_scrape_up{{color="{color}"}} {1 if ok else 0}',
                 f'stayflow_backend_scrape_duration_seconds{{color="{color}"}} {took:.6f}',
                 f'stayflow_backend_scrape_bytes{{color="{color}"}} {len(body) if ok else 0}']
        if ok:
            samples += tagged(body, color, seen)
    return "\n".join(meta + samples) + "\n"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?", 1)[0] != "/metrics":
            self.send_error(404)
            return
        payload = render().encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_):          # one line per scrape every 30 s is noise; failures are in the metrics
        pass


def main():
    server = ThreadingHTTPServer(LISTEN, Handler)
    server.daemon_threads = True
    print(f"relay for {', '.join(host_of(color) for color in COLORS)} on {LISTEN[0]}:{LISTEN[1]}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    sys.exit(main())
