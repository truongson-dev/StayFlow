#!/usr/bin/env python3
"""StayFlow traffic metrics for node_exporter's textfile collector.

Tails two access logs and keeps CUMULATIVE counters, so Prometheus can rate() them over any window (the older
nginx-metrics-exporter.py renders rolling 24h gauges, which cannot answer "5xx over 1h" or "requests per minute").

  edge  /var/log/nginx/room.diid.vn.access.log   the host edge, format diid_metrics. Works today and after the cutover.
        Everything visitors hit on room.diid.vn (API, guest PWA, Console). No path, no color, by design.
  api   <backend-logs>/stayflow-nginx.json.log     stdout of the private stayflow-nginx (Docker json-file), format
        stayflow_json (nginx/conf.d/stayflow.conf). Only exists after the blue/green cutover. Path (never the query) and
        the backend color that answered.

Privacy: labels hold only a status class, a color, a method and a NORMALISED route (ids, tokens and guest codes
become :id/:code). Nothing else of a request is kept.

Bounded by design:
  * at most READ_LIMIT bytes are parsed per cycle, a line over LINE_LIMIT bytes is dropped;
  * a route label is only LEARNED from an answer that proves the route exists (LEARN_STATUSES); every other path that
    was never learned, such as a scanner's random /api/... getting 401 or 404, counts as one "(unmatched)" route, so
    nobody can fill the label space. At most MAX_ROUTES are learned, further ones count as "(other)";
  * a request that took more than LONG_SECONDS (SSE streams, long polls) is counted apart and is NOT in the latency
    histograms: it would otherwise sit in +Inf and turn every high percentile into "the longest bucket".
  * a restart starts from the END of an existing log (no replay) and from the START of a log that appears later.
Staleness is visible, never zero: every cycle writes stayflow_traffic_exporter_last_success_timestamp_seconds.
"""
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time

EDGE_LOG = os.environ.get("STAYFLOW_EDGE_LOG", "/var/log/nginx/room.diid.vn.access.log")
API_LOG = os.environ.get("STAYFLOW_API_LOG", "/var/log/backend-container-logs/stayflow-nginx.json.log")
OUTPUT = Path(os.environ.get("STAYFLOW_TRAFFIC_OUTPUT", "/metrics/stayflow-traffic.prom"))
INTERVAL = float(os.environ.get("STAYFLOW_TRAFFIC_INTERVAL", "15"))

BUCKETS = (0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30)
LONG_SECONDS = 30
MAX_ROUTES = 300
MAX_SEGMENTS = 12                                       # the deepest controller mapping has 10 segments
READ_LIMIT = 8 * 1024 * 1024
LINE_LIMIT = 64 * 1024
CLASSES = ("1xx", "2xx", "3xx", "4xx", "5xx")
COLORS = ("blue", "green")
METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
# Only these answers prove that a route exists. 401/403/404 are what a scanner gets on any random path, and 5xx is also
# what the proxy answers for every path when the backend is down, so none of them may create a label.
LEARN_STATUSES = frozenset(range(200, 400)) | {400, 409, 422}
HEAD_BYTES = 64
VISITOR_LISTENERS = {"public", "trusted"}
EXCLUDED_PREFIXES = ("/actuator/", "/__live")
# A path segment is a fixed API word when it has no digit (every fixed segment of every controller mapping is
# [a-z-]+, plus stayflow-logo.png). Anything with a digit is a dynamic value: numbers, UUIDs, ISO dates (2026-11-04),
# codes (BK-20261104-0007, INV-2026-000123) and room numbers (A101). Long tokens and ids made of letters only are
# caught by the second pattern.
HAS_DIGIT = re.compile(r"\d")
ID_SEGMENT = re.compile(r"^(?:[0-9a-fA-F]{16,}|[A-Za-z0-9_~-]{24,})$")


def status_class(status):
    return f"{status // 100}xx" if 100 <= status <= 599 else None


class Histogram:
    """Cumulative buckets on render; stores per-bucket counts so an observation costs one increment."""

    def __init__(self):
        self.counts = [0] * len(BUCKETS)
        self.total = 0
        self.sum = 0.0

    def observe(self, seconds):
        for index, bound in enumerate(BUCKETS):
            if seconds <= bound:
                self.counts[index] += 1
                break
        self.total += 1
        self.sum += seconds

    def lines(self, name, labels):
        out, running = [], 0
        for bound, count in zip(BUCKETS, self.counts):
            running += count
            out.append(f"{name}_bucket{{{labels}{',' if labels else ''}le=\"{bound:g}\"}} {running}")
        out.append(f"{name}_bucket{{{labels}{',' if labels else ''}le=\"+Inf\"}} {self.total}")
        suffix = f"{{{labels}}}" if labels else ""
        out.append(f"{name}_sum{suffix} {self.sum:.9g}")
        out.append(f"{name}_count{suffix} {self.total}")
        return out


class Tail:
    """Reads the complete lines appended to one file; survives rotation, truncation and a file that appears late."""

    def __init__(self, path):
        self.path = path
        self.handle = None
        self.inode = None
        self.head = b""
        self.buffer = b""
        self.first = True
        self.readable = False
        self.dropped = 0

    def _open(self, from_end):
        handle = open(self.path, "rb")
        if from_end:
            handle.seek(0, os.SEEK_END)
        self.handle, self.inode, self.buffer = handle, os.fstat(handle.fileno()).st_ino, b""
        self.head = os.pread(handle.fileno(), HEAD_BYTES, 0)

    def _close(self):
        if self.handle is not None:
            self.handle.close()
        self.handle, self.inode, self.buffer, self.head = None, None, b"", b""

    def _truncated(self):
        """True when the file we hold is no longer the one we were reading: it got smaller than our offset, or it was
        emptied and regrown past our offset between two polls, which only its first bytes (a timestamp in every log
        line) can tell."""
        fd = self.handle.fileno()
        if os.fstat(fd).st_size < self.handle.tell():
            return True
        return bool(self.head) and os.pread(fd, len(self.head), 0) != self.head

    def poll(self):
        """Complete lines (bytes) available now, at most READ_LIMIT bytes of them."""
        if self.handle is None:
            try:
                self._open(from_end=self.first)
            except OSError:
                self.readable = False
                self.first = False
                return []
            self.first = False
        self.readable = True
        try:
            if self._truncated():
                self.handle.seek(0)          # truncated in place, possibly regrown since the last poll
                self.buffer, self.head = b"", b""
            chunk = self.handle.read(READ_LIMIT)
            if len(self.head) < HEAD_BYTES:
                self.head = os.pread(self.handle.fileno(), HEAD_BYTES, 0)
        except OSError:
            self._close()
            self.readable = False
            return []
        if not chunk:
            # Drained. When the path now names another file (rotation, a fresh hard link), continue there from byte 0.
            try:
                if os.stat(self.path).st_ino != self.inode:
                    self._close()
            except OSError:
                self._close()
                self.readable = False
            return []
        data = self.buffer + chunk
        *lines, self.buffer = data.split(b"\n")
        if len(self.buffer) > LINE_LIMIT:
            self.buffer = b""
            self.dropped += 1
        kept = [line for line in lines if len(line) <= LINE_LIMIT]
        self.dropped += len(lines) - len(kept)
        return kept


def parse_seconds(value):
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return None
    return seconds if 0 <= seconds < 1e7 else None


def normalise_route(path):
    """/api/booking/…/bookings/BK-20261104-0007/checkin -> /api/booking/…/bookings/:id/checkin. No query string."""
    segments = [segment for segment in str(path).split("?", 1)[0].split("/") if segment][:MAX_SEGMENTS]
    cleaned = []
    for segment in segments:
        masked = (len(segment) > 40 or HAS_DIGIT.search(segment) or ID_SEGMENT.match(segment)
                  or any(char in segment for char in "@%:"))
        cleaned.append(segment if segment == ":code" else (":id" if masked else segment))
    return "/" + "/".join(cleaned)


def escape(value):
    return str(value).replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")


class Metrics:
    def __init__(self):
        self.edge_requests = {cls: 0 for cls in CLASSES}
        self.edge_latency = Histogram()
        self.edge_long = 0
        self.color_requests = {(color, cls): 0 for color in COLORS for cls in CLASSES}
        self.color_latency = {color: Histogram() for color in COLORS}
        self.color_long = {color: 0 for color in COLORS}
        self.route_requests = {}
        self.route_latency = {}
        self.route_long = {}
        self.routes = set()
        self.lines = {"edge": {"ok": 0, "bad": 0}, "api": {"ok": 0, "bad": 0}}
        self.last_line = {}

    # --- edge ---------------------------------------------------------------------------------------------------
    def edge_line(self, raw):
        try:
            row = json.loads(raw)
            status = int(row["status"])
            cls = status_class(status)
        except (ValueError, TypeError, KeyError):
            cls = None
        if cls is None:
            self.lines["edge"]["bad"] += 1
            return
        self.lines["edge"]["ok"] += 1
        self.last_line["edge"] = time.time()
        self.edge_requests[cls] += 1
        seconds = parse_seconds(row.get("request_time"))
        if seconds is None:
            return
        if seconds > LONG_SECONDS:
            self.edge_long += 1
        else:
            self.edge_latency.observe(seconds)

    # --- api (stayflow-nginx, wrapped by Docker's json-file driver) -------------------------------------------------
    def api_line(self, raw):
        try:
            wrapper = json.loads(raw)
            if wrapper.get("stream") != "stdout":
                return                                   # nginx notices and warnings go to stderr
            row = json.loads(wrapper["log"])
            status = int(row["status"])
            cls = status_class(status)
            method = row.get("method") if row.get("method") in METHODS else "OTHER"
            path = str(row.get("path") or "")
        except (ValueError, TypeError, KeyError, AttributeError):
            cls = None
        if cls is None:
            self.lines["api"]["bad"] += 1
            return
        if row.get("lis") not in VISITOR_LISTENERS or path.startswith(EXCLUDED_PREFIXES):
            return                                       # preview smoke tests and probes are not visitors
        self.lines["api"]["ok"] += 1
        self.last_line["api"] = time.time()
        color = row.get("color") if row.get("color") in COLORS else "unknown"
        route = self.route_for(path, status)
        seconds = parse_seconds(row.get("rt"))
        self.color_requests[(color, cls)] = self.color_requests.get((color, cls), 0) + 1
        self.route_requests[(route, method, cls)] = self.route_requests.get((route, method, cls), 0) + 1
        if seconds is None:
            return
        color_latency = self.color_latency.setdefault(color, Histogram())
        route_latency = self.route_latency.setdefault((route, method), Histogram())
        if seconds > LONG_SECONDS:
            self.color_long[color] = self.color_long.get(color, 0) + 1
            self.route_long[(route, method)] = self.route_long.get((route, method), 0) + 1
        else:
            color_latency.observe(seconds)
            route_latency.observe(seconds)

    def route_for(self, path, status):
        """The label of this request's route. A route is learned only from an answer that proves it exists."""
        route = normalise_route(path)
        if route in self.routes:
            return route
        if status not in LEARN_STATUSES:
            return "(unmatched)"                         # a path that never answered properly: scanner noise
        if len(self.routes) >= MAX_ROUTES:
            return "(other)"
        self.routes.add(route)
        return route

    # --- exposition -----------------------------------------------------------------------------------------------
    def render(self, tails, now):
        out = []

        def family(name, kind, text):
            out.extend([f"# HELP {name} {text}", f"# TYPE {name} {kind}"])

        family("stayflow_edge_requests_total", "counter", "Requests answered by the host edge for room.diid.vn, by status class.")
        out += [f'stayflow_edge_requests_total{{class="{cls}"}} {n}' for cls, n in self.edge_requests.items()]
        family("stayflow_edge_request_duration_seconds", "histogram",
               f"Edge request time of requests that took up to {LONG_SECONDS}s.")
        out += self.edge_latency.lines("stayflow_edge_request_duration_seconds", "")
        family("stayflow_edge_long_requests_total", "counter",
               f"Edge requests that took more than {LONG_SECONDS}s (streams, long polls); not in the histogram.")
        out.append(f"stayflow_edge_long_requests_total {self.edge_long}")

        family("stayflow_api_requests_total", "counter",
               "Requests through stayflow-nginx by backend color and status class (visitor listeners only).")
        out += [f'stayflow_api_requests_total{{color="{c}",class="{k}"}} {n}' for (c, k), n in sorted(self.color_requests.items())]
        family("stayflow_api_request_duration_seconds", "histogram",
               f"stayflow-nginx request time by backend color, up to {LONG_SECONDS}s.")
        for color, histogram in sorted(self.color_latency.items()):
            out += histogram.lines("stayflow_api_request_duration_seconds", f'color="{color}"')
        family("stayflow_api_long_requests_total", "counter",
               f"stayflow-nginx requests over {LONG_SECONDS}s by backend color; not in the histogram.")
        out += [f'stayflow_api_long_requests_total{{color="{c}"}} {n}' for c, n in sorted(self.color_long.items())]

        family("stayflow_api_route_requests_total", "counter",
               "Requests through stayflow-nginx by normalised route, method and status class.")
        out += [f'stayflow_api_route_requests_total{{route="{escape(r)}",method="{m}",class="{k}"}} {n}'
                for (r, m, k), n in sorted(self.route_requests.items())]
        family("stayflow_api_route_request_duration_seconds", "histogram",
               f"stayflow-nginx request time by normalised route and method, up to {LONG_SECONDS}s.")
        for (route, method), histogram in sorted(self.route_latency.items()):
            out += histogram.lines("stayflow_api_route_request_duration_seconds", f'route="{escape(route)}",method="{method}"')
        family("stayflow_api_route_long_requests_total", "counter",
               f"stayflow-nginx requests over {LONG_SECONDS}s by route and method; not in the histogram.")
        out += [f'stayflow_api_route_long_requests_total{{route="{escape(r)}",method="{m}"}} {n}'
                for (r, m), n in sorted(self.route_long.items())]

        family("stayflow_traffic_lines_total", "counter", "Log lines read by this exporter, by source and result.")
        for source in ("edge", "api"):
            dropped = tails[source].dropped
            out.append(f'stayflow_traffic_lines_total{{source="{source}",result="ok"}} {self.lines[source]["ok"]}')
            out.append(f'stayflow_traffic_lines_total{{source="{source}",result="bad"}} {self.lines[source]["bad"] + dropped}')
        family("stayflow_traffic_source_up", "gauge", "1 when the log file can be read, 0 when it is missing or unreadable.")
        out += [f'stayflow_traffic_source_up{{source="{s}"}} {int(tails[s].readable)}' for s in ("edge", "api")]
        family("stayflow_traffic_source_last_line_timestamp_seconds", "gauge",
               "When this exporter last read a request from the source (absent until the first one).")
        out += [f'stayflow_traffic_source_last_line_timestamp_seconds{{source="{s}"}} {t:.3f}'
                for s, t in sorted(self.last_line.items())]
        family("stayflow_traffic_exporter_last_success_timestamp_seconds", "gauge", "Last completed cycle of this exporter.")
        out += [f"stayflow_traffic_exporter_last_success_timestamp_seconds {now:.3f}", ""]
        return "\n".join(out)


def write_atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=".stayflow-traffic-", dir=path.parent, text=True)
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


def cycle(metrics, tails):
    for line in tails["edge"].poll():
        metrics.edge_line(line)
    for line in tails["api"].poll():
        metrics.api_line(line)
    write_atomic(OUTPUT, metrics.render(tails, time.time()))


def main():
    metrics = Metrics()
    tails = {"edge": Tail(EDGE_LOG), "api": Tail(API_LOG)}
    while True:
        try:
            cycle(metrics, tails)
        except Exception as error:                       # one bad cycle must not stop the exporter
            print(f"cycle failed: {type(error).__name__}", flush=True)
        time.sleep(INTERVAL)


if __name__ == "__main__":
    sys.exit(main())
