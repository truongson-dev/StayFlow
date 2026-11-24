"""Monitoring exporters and log format: traffic tail/aggregation, ops (live color, backup age), stayflow_json color.

No Docker, no network, no host paths: logs and state live in a temporary directory, `docker` is a stub on PATH.
"""
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import textwrap
import tracemalloc
import unittest

PRODUCTION = Path(__file__).resolve().parents[1]
MONITORING = PRODUCTION / "monitoring"
NGINX = PRODUCTION / "nginx"
BACKEND_SOURCES = PRODUCTION.parents[2] / "backend/src/main/kotlin"


def load(name, filename, **env):
    """Import a hyphenated script with its environment settings applied (they are read at import time)."""
    saved = {key: os.environ.get(key) for key in env}
    os.environ.update(env)
    try:
        spec = importlib.util.spec_from_file_location(name, MONITORING / filename)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def samples(text):
    """Exposition text -> {(name, frozenset(labels)): value}; fails the test on a malformed line."""
    out = {}
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        match = re.fullmatch(r'([a-zA-Z_:][a-zA-Z0-9_:]*)(\{[^}]*\})? (-?[0-9.e+-]+|NaN|\+Inf)', line)
        assert match, f"malformed exposition line: {line!r}"
        labels = frozenset(re.findall(r'([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"', match.group(2) or ""))
        out[(match.group(1), labels)] = float(match.group(3))
    return out


def value(parsed, name, **labels):
    return parsed[(name, frozenset(labels.items()))]


class TrafficCase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.edge, self.api, self.out = self.tmp / "edge.log", self.tmp / "api.log", self.tmp / "out/traffic.prom"
        self.mod = load("traffic", "stayflow-traffic-exporter.py", STAYFLOW_EDGE_LOG=str(self.edge),
                        STAYFLOW_API_LOG=str(self.api), STAYFLOW_TRAFFIC_OUTPUT=str(self.out))
        self.metrics = self.mod.Metrics()
        self.tails = {"edge": self.mod.Tail(str(self.edge)), "api": self.mod.Tail(str(self.api))}
        for tail in self.tails.values():
            self.addCleanup(tail._close)

    def cycle(self):
        self.mod.OUTPUT = self.out
        self.mod.cycle(self.metrics, self.tails)
        return samples(self.out.read_text())

    @staticmethod
    def edge_line(status=200, seconds="0.100"):
        return json.dumps({"time": "2026-11-04T01:00:00+00:00", "request_id": "x", "host": "room.diid.vn", "method": "GET",
                           "status": status, "request_time": seconds, "upstream_status": str(status),
                           "upstream_response_time": seconds}) + "\n"

    @staticmethod
    def api_line(status=200, path="/api/task/tasks", seconds=0.1, color="blue", lis="public", method="GET", stream="stdout"):
        inner = json.dumps({"ts": 1.0, "status": status, "method": method, "path": path, "rt": seconds, "us": str(status),
                            "lis": lis, "color": color})
        return json.dumps({"log": inner + "\n", "stream": stream, "time": "2026-11-04T01:00:00Z"}) + "\n"


class TailTests(TrafficCase):
    def test_an_existing_log_is_read_from_its_end_so_a_restart_never_replays_history(self):
        self.edge.write_text(self.edge_line() * 3)
        self.assertEqual(self.tails["edge"].poll(), [])
        with self.edge.open("a") as stream:
            stream.write(self.edge_line())
        self.assertEqual(len(self.tails["edge"].poll()), 1)

    def test_a_log_that_appears_later_is_read_from_its_first_byte(self):
        self.assertEqual(self.tails["api"].poll(), [])
        self.assertFalse(self.tails["api"].readable)
        self.api.write_text(self.api_line() * 2)
        self.assertEqual(len(self.tails["api"].poll()), 2)
        self.assertTrue(self.tails["api"].readable)

    def test_a_partial_last_line_waits_for_its_newline(self):
        self.edge.write_text("")
        self.tails["edge"].poll()
        with self.edge.open("a") as stream:
            stream.write('{"status":2')
        self.assertEqual(self.tails["edge"].poll(), [])
        with self.edge.open("a") as stream:
            stream.write('00}\n')
        self.assertEqual(self.tails["edge"].poll(), [b'{"status":200}'])

    def test_rotation_drains_the_old_file_then_continues_in_the_new_one(self):
        self.edge.write_text("")
        tail = self.tails["edge"]
        tail.poll()
        with self.edge.open("a") as stream:
            stream.write("a\n")
        os.rename(self.edge, self.tmp / "edge.log.1")
        self.edge.write_text("b\n")
        seen = []
        for _ in range(4):
            seen += tail.poll()
        self.assertEqual(seen, [b"a", b"b"])

    def test_truncation_in_place_restarts_at_the_beginning(self):
        self.edge.write_text("")
        tail = self.tails["edge"]
        tail.poll()
        with self.edge.open("a") as stream:
            stream.write("one\ntwo\n")
        self.assertEqual(len(tail.poll()), 2)
        self.edge.write_text("three\n")
        self.assertEqual(tail.poll(), [b"three"])

    def test_a_file_emptied_and_regrown_past_the_old_offset_between_polls_is_read_from_the_start(self):
        self.edge.write_text("")
        tail = self.tails["edge"]
        tail.poll()
        first = "".join(f'{{"time":"2026-11-04T01:00:0{n}+00:00","n":{n}}}\n' for n in range(3))
        with self.edge.open("a") as stream:
            stream.write(first)
        self.assertEqual(len(tail.poll()), 3)
        # Truncated in place and regrown beyond the old offset before the next poll: size alone cannot tell.
        regrown = "".join(f'{{"time":"2026-11-04T02:00:0{n}+00:00","n":{n}}}\n' for n in range(6))
        self.assertGreater(len(regrown), len(first))
        self.edge.write_text(regrown)
        self.assertEqual(len(tail.poll()), 6)
        self.assertEqual(tail.poll(), [])

    def test_an_append_is_not_mistaken_for_a_regrown_file(self):
        self.edge.write_text("")
        tail = self.tails["edge"]
        tail.poll()
        seen = 0
        for n in range(5):
            with self.edge.open("a") as stream:
                stream.write(f'{{"time":"2026-11-04T01:00:0{n}+00:00"}}\n')
            seen += len(tail.poll())
        self.assertEqual(seen, 5)

    def test_a_docker_rotation_seen_through_a_hard_link_loses_no_line(self):
        """update-backend-log-links.sh hard-links the docker json log; Docker rotates by rename + a new file, and the
        script re-links within 15 seconds. Lines written to the new file before the re-link must still be read."""
        docker = self.tmp / "docker-json.log"
        docker.write_text("")
        os.link(docker, self.api)
        tail = self.tails["api"]
        tail.poll()
        with docker.open("a") as stream:
            stream.write("old-1\n")
        os.rename(docker, self.tmp / "docker-json.log.1")      # the hard link now names the rotated file
        docker.write_text("new-1\n")
        seen = tail.poll()
        os.unlink(self.api)
        os.link(docker, self.api)                              # the next run of the link script
        with docker.open("a") as stream:
            stream.write("new-2\n")
        for _ in range(4):
            seen += tail.poll()
        self.assertEqual(seen, [b"old-1", b"new-1", b"new-2"])

    def test_a_missing_file_is_reported_as_unreadable_not_as_zero_traffic(self):
        parsed = self.cycle()
        self.assertEqual(value(parsed, "stayflow_traffic_source_up", source="edge"), 0)
        self.assertEqual(value(parsed, "stayflow_traffic_source_up", source="api"), 0)

    def test_a_cycle_reads_at_most_the_byte_budget_and_the_rest_next_cycle(self):
        self.mod.READ_LIMIT = len(self.edge_line()) * 5
        self.edge.write_text("")
        tail = self.tails["edge"]
        tail.poll()
        with self.edge.open("a") as stream:
            stream.write(self.edge_line() * 12)
        counts = [len(tail.poll()) for _ in range(4)]
        self.assertLessEqual(max(counts), 5)
        self.assertEqual(sum(counts), 12)

    def test_a_line_over_the_limit_is_dropped_and_counted(self):
        self.edge.write_text("")
        self.tails["edge"].poll()
        with self.edge.open("a") as stream:
            stream.write("x" * (self.mod.LINE_LIMIT + 10) + "\n" + self.edge_line())
        self.assertEqual(len(self.tails["edge"].poll()), 1)
        self.assertEqual(self.tails["edge"].dropped, 1)


class EdgeTests(TrafficCase):
    def feed(self, *lines):
        self.edge.write_text("")
        self.cycle()
        with self.edge.open("a") as stream:
            stream.writelines(lines)
        return self.cycle()

    def test_status_classes_are_always_present_even_at_zero(self):
        parsed = self.cycle()
        for cls in ("1xx", "2xx", "3xx", "4xx", "5xx"):
            self.assertEqual(value(parsed, "stayflow_edge_requests_total", **{"class": cls}), 0)

    def test_requests_are_counted_by_class_and_timed(self):
        parsed = self.feed(self.edge_line(200, "0.040"), self.edge_line(502, "5.000"), self.edge_line(404, "0.010"))
        self.assertEqual(value(parsed, "stayflow_edge_requests_total", **{"class": "2xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_edge_requests_total", **{"class": "4xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_edge_requests_total", **{"class": "5xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_edge_request_duration_seconds_count"), 3)
        self.assertEqual(value(parsed, "stayflow_edge_request_duration_seconds_bucket", le="0.05"), 2)
        self.assertEqual(value(parsed, "stayflow_edge_request_duration_seconds_bucket", le="5"), 3)
        self.assertEqual(value(parsed, "stayflow_edge_request_duration_seconds_bucket", le="+Inf"), 3)

    def test_a_stream_is_counted_apart_and_kept_out_of_the_latency_histogram(self):
        parsed = self.feed(self.edge_line(200, "0.100"), self.edge_line(200, "3600.000"))
        self.assertEqual(value(parsed, "stayflow_edge_requests_total", **{"class": "2xx"}), 2)
        self.assertEqual(value(parsed, "stayflow_edge_long_requests_total"), 1)
        self.assertEqual(value(parsed, "stayflow_edge_request_duration_seconds_count"), 1)

    def test_garbage_lines_are_counted_bad_and_never_break_the_cycle(self):
        parsed = self.feed("not json\n", '{"status":"abc"}\n', "[]\n", self.edge_line())
        self.assertEqual(value(parsed, "stayflow_traffic_lines_total", source="edge", result="bad"), 3)
        self.assertEqual(value(parsed, "stayflow_traffic_lines_total", source="edge", result="ok"), 1)

    def test_the_heartbeat_and_last_line_time_are_exported(self):
        parsed = self.feed(self.edge_line())
        self.assertGreater(value(parsed, "stayflow_traffic_exporter_last_success_timestamp_seconds"), 1e9)
        self.assertGreater(value(parsed, "stayflow_traffic_source_last_line_timestamp_seconds", source="edge"), 1e9)

    def test_no_last_line_time_before_the_first_request(self):
        parsed = self.cycle()
        self.assertNotIn(("stayflow_traffic_source_last_line_timestamp_seconds", frozenset({("source", "edge")})), parsed)


class ApiTests(TrafficCase):
    def feed(self, *lines):
        self.api.write_text("")
        self.cycle()
        with self.api.open("a") as stream:
            stream.writelines(lines)
        return self.cycle()

    def test_both_colors_exist_at_zero_before_any_request(self):
        parsed = self.cycle()
        for color in ("blue", "green"):
            self.assertEqual(value(parsed, "stayflow_api_requests_total", color=color, **{"class": "5xx"}), 0)
            self.assertEqual(value(parsed, "stayflow_api_request_duration_seconds_count", color=color), 0)

    def test_requests_are_counted_per_color_and_per_route(self):
        parsed = self.feed(self.api_line(200, color="blue"), self.api_line(500, color="green"),
                           self.api_line(200, path="/api/booking/bookings/123e4567-e89b-12d3-a456-426614174000/checkin",
                                         method="POST", seconds=0.8, color="green"))
        self.assertEqual(value(parsed, "stayflow_api_requests_total", color="blue", **{"class": "2xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_api_requests_total", color="green", **{"class": "5xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_api_route_requests_total", route="/api/booking/bookings/:id/checkin",
                               method="POST", **{"class": "2xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_api_route_request_duration_seconds_bucket",
                               route="/api/booking/bookings/:id/checkin", method="POST", le="1"), 1)
        self.assertEqual(value(parsed, "stayflow_api_route_request_duration_seconds_bucket",
                               route="/api/booking/bookings/:id/checkin", method="POST", le="0.5"), 0)

    def test_only_visitor_listeners_count_and_probes_are_not_visitors(self):
        parsed = self.feed(self.api_line(lis="preview"), self.api_line(path="/actuator/health"),
                           self.api_line(path="/__live"), self.api_line(lis="trusted"), self.api_line(lis="public"))
        self.assertEqual(value(parsed, "stayflow_traffic_lines_total", source="api", result="ok"), 2)

    def test_stderr_lines_are_ignored_not_called_bad(self):
        parsed = self.feed(self.api_line(stream="stderr"), self.api_line())
        self.assertEqual(value(parsed, "stayflow_traffic_lines_total", source="api", result="bad"), 0)

    def test_a_request_without_a_color_is_unknown_never_blue(self):
        parsed = self.feed(self.api_line(color=""))
        self.assertEqual(value(parsed, "stayflow_api_requests_total", color="unknown", **{"class": "2xx"}), 1)
        self.assertEqual(value(parsed, "stayflow_api_requests_total", color="blue", **{"class": "2xx"}), 0)

    def test_a_stream_route_is_counted_apart_and_not_a_slow_api(self):
        parsed = self.feed(self.api_line(path="/api/notification/stream", seconds=3000.0))
        self.assertEqual(value(parsed, "stayflow_api_route_long_requests_total", route="/api/notification/stream", method="GET"), 1)
        self.assertEqual(value(parsed, "stayflow_api_route_request_duration_seconds_count",
                               route="/api/notification/stream", method="GET"), 0)

    def test_unknown_methods_and_labels_cannot_inject_extra_series(self):
        parsed = self.feed(self.api_line(method='GET"} 1\nevil{x="'), self.api_line(path='/api/a"b\\c'))
        text = self.out.read_text()
        self.assertNotIn("evil", text)
        self.assertIn('method="OTHER"', text)
        samples(text)

    def test_the_route_set_is_capped_and_unknown_paths_collapse(self):
        self.mod.MAX_ROUTES = 3
        parsed = self.feed(*[self.api_line(path=f"/api/area{'abcdef'[i]}/list") for i in range(6)],
                           self.api_line(404, path="/api/wp-admin/setup.php"))
        routes = {dict(labels)["route"] for (name, labels) in parsed if name == "stayflow_api_route_requests_total"}
        self.assertEqual(len(routes), 5, routes)       # 3 real, "(other)", "(unmatched)"
        self.assertIn("(other)", routes)
        self.assertIn("(unmatched)", routes)

    def test_a_404_on_a_route_that_answers_otherwise_keeps_its_route(self):
        parsed = self.feed(self.api_line(200, path="/api/task/tasks/42"), self.api_line(404, path="/api/task/tasks/43"))
        self.assertEqual(value(parsed, "stayflow_api_route_requests_total", route="/api/task/tasks/:id", method="GET",
                               **{"class": "4xx"}), 1)


class RouteLearningTests(TrafficCase):
    def test_a_flood_of_random_401_paths_cannot_fill_the_route_slots_or_the_memory(self):
        import random
        rng = random.Random(7)
        self.metrics.api_line(self.api_line(200, path="/api/task/tasks/9").encode())
        lines = []
        for _ in range(200_000):
            words = "/".join("".join(rng.choices("abcdefghij", k=rng.randint(3, 9))) for _ in range(rng.randint(2, 5)))
            lines.append(self.api_line(rng.choice((401, 401, 403, 404, 502)), path=f"/api/{words}").encode())
        for line in lines[:100_000]:
            self.metrics.api_line(line)
        tracemalloc.start()                        # the second half must not grow anything that outlives a request
        try:
            before = tracemalloc.get_traced_memory()[0]
            for line in lines[100_000:]:
                self.metrics.api_line(line)
            grown = tracemalloc.get_traced_memory()[0] - before
        finally:
            tracemalloc.stop()
        self.assertEqual(self.metrics.routes, {"/api/task/tasks/:id"})
        self.assertLess(len(self.metrics.route_requests), 100)
        self.assertLess(grown, 2_000_000, f"memory grew by {grown} bytes")
        # a real route still gets its own label after the flood
        self.metrics.api_line(self.api_line(200, path="/api/booking/bookings/BK-20261104-0007/checkin", method="POST").encode())
        self.mod.OUTPUT = self.out
        parsed = samples(self.metrics.render(self.tails, 1.0))
        self.assertIn(("stayflow_api_route_requests_total", frozenset({("route", "/api/booking/bookings/:id/checkin"),
                                                                    ("method", "POST"), ("class", "2xx")})), parsed)
        unmatched = sum(v for (name, labels), v in parsed.items()
                        if name == "stayflow_api_route_requests_total" and ("route", "(unmatched)") in labels)
        self.assertGreater(unmatched, 190_000)

    def test_only_answers_that_prove_the_route_exists_create_a_label(self):
        for status, word in zip((401, 403, 404, 500, 502, 503), "abcdef"):
            self.metrics.api_line(self.api_line(status, path=f"/api/never/{word}").encode())
        self.assertEqual(self.metrics.routes, set())
        for status, word in zip((200, 201, 204, 302, 400, 409, 422), "abcdefg"):
            self.metrics.api_line(self.api_line(status, path=f"/api/learned/{word}").encode())
        self.assertEqual(len(self.metrics.routes), 7)

    def test_a_learned_route_keeps_its_label_when_it_answers_401_or_404_later(self):
        self.metrics.api_line(self.api_line(200, path="/api/task/tasks/1").encode())
        for status in (401, 404):
            self.assertEqual(self.metrics.route_for("/api/task/tasks/2", status), "/api/task/tasks/:id")

    def test_the_cap_is_on_learned_routes_and_counts_the_rest_as_other(self):
        self.mod.MAX_ROUTES = 2
        labels = [self.metrics.route_for(f"/api/area{word}/list", 200) for word in "abcd"]
        self.assertEqual(labels, ["/api/areaa/list", "/api/areab/list", "(other)", "(other)"])


class RouteTests(unittest.TestCase):
    mod = load("traffic_routes", "stayflow-traffic-exporter.py")

    @staticmethod
    def controller_paths():
        """Every full path of every REST controller: class-level @RequestMapping plus each method mapping."""
        paths = set()
        for source in BACKEND_SOURCES.rglob("*Controller*.kt"):
            text = source.read_text()
            base = re.search(r'@RequestMapping\(\s*(?:value\s*=\s*|path\s*=\s*)?\[?"([^"]*)"', text)
            for mapping in re.finditer(r'@(?:Get|Post|Put|Patch|Delete)Mapping(?:\(([^)]*)\))?', text):
                sub = re.search(r'"([^"]*)"', mapping.group(1) or "")
                path = (base.group(1) if base else "") + (sub.group(1) if sub else "")
                if path.startswith("/"):
                    paths.add(path)
        return paths

    def test_every_dynamic_segment_of_every_real_controller_path_becomes_a_placeholder(self):
        paths = self.controller_paths()
        self.assertGreater(len(paths), 300, "the controller sources were not found")
        # Path variables that hold a fixed vocabulary (an enum or a catalog key), not an identifier.
        vocabulary = {"platform", "collection", "key"}
        values = ["123e4567-e89b-12d3-a456-426614174000", "42", "2026-11-04", "BK-20261104-0007", "INV-2026-000123", "A101"]
        for path in sorted(paths):
            if re.search(r"[^/{}]\{|\}[^/]", path):
                continue                                     # a segment mixing text and a variable (a static icon file)
            for value_ in values:
                concrete = "/".join(
                    (":code" if name == "code" else "ENUM" if name in vocabulary else value_)
                    if (name := (re.fullmatch(r"\{(\w+)\}", segment) or [None, None])[1]) else segment
                    for segment in path.split("/"))
                expected = "/".join(
                    (":code" if (m := re.fullmatch(r"\{(\w+)\}", s)) and m[1] == "code" else
                     "ENUM" if m and m[1] in vocabulary else ":id" if m else s)
                    for s in path.split("/"))
                with self.subTest(path=path, value=value_):
                    self.assertEqual(self.mod.normalise_route(concrete), expected)

    def test_dates_codes_and_room_numbers_from_the_finance_and_booking_controllers(self):
        cases = {
            "/api/finance/accommodations/123e4567-e89b-12d3-a456-426614174000/business-days/2026-11-04/close":
                "/api/finance/accommodations/:id/business-days/:id/close",
            "/api/finance/accommodations/7/business-days/2026-11-04": "/api/finance/accommodations/:id/business-days/:id",
            "/api/booking/accommodations/7/bookings/BK-20261104-0007/rooms/A101/checkout-chat":
                "/api/booking/accommodations/:id/bookings/:id/rooms/:id/checkout-chat",
            "/api/einvoice/accommodations/7/invoices/INV-2026-000123": "/api/einvoice/accommodations/:id/invoices/:id",
            "/api/communication/accommodations/7/channels/9/voice/ptt/devices/dev1/ready":
                "/api/communication/accommodations/:id/channels/:id/voice/ptt/devices/:id/ready",
        }
        for path, expected in cases.items():
            with self.subTest(path=path):
                self.assertEqual(self.mod.normalise_route(path), expected)

    def test_no_fixed_api_word_is_ever_masked(self):
        for path in self.controller_paths():
            for segment in path.split("/"):
                if segment and "{" not in segment:
                    with self.subTest(segment=segment):
                        self.assertEqual(self.mod.normalise_route("/" + segment), "/" + segment)

    def test_ids_tokens_and_guest_codes_never_become_labels(self):
        cases = {
            "/api/task/tasks/42": "/api/task/tasks/:id",
            "/api/booking/123e4567-e89b-12d3-a456-426614174000": "/api/booking/:id",
            "/api/x/9f86d081884c7d659a2feaa0c55ad015a3bf4f1b": "/api/x/:id",
            "/api/guest/checkin-groups/:code/submit": "/api/guest/checkin-groups/:code/submit",
            "/api/user/alice@example.com": "/api/user/:id",
            "/api/configuration/app-updates/public/ANDROID": "/api/configuration/app-updates/public/ANDROID",
            "/api/a/b/c/d/e/f/g/h/i/j/k/l/m/n": "/api/a/b/c/d/e/f/g/h/i/j/k",
            "/api/area/2026-11-04": "/api/area/:id",
            "/api/rooms/A101/status": "/api/rooms/:id/status",
            "/api/support/mail/stayflow-logo.png": "/api/support/mail/stayflow-logo.png",
        }
        for path, expected in cases.items():
            with self.subTest(path=path):
                self.assertEqual(self.mod.normalise_route(path), expected)

    def test_a_query_string_is_dropped_even_if_one_slipped_into_the_path(self):
        self.assertEqual(self.mod.normalise_route("/api/a?token=secret"), "/api/a")


class OutputTests(TrafficCase):
    def test_the_file_is_replaced_atomically_world_readable_and_leaves_no_temp(self):
        self.cycle()
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o644)
        self.assertEqual([p.name for p in self.out.parent.iterdir()], ["traffic.prom"])

    def test_every_family_has_help_and_type_and_the_text_is_well_formed(self):
        self.api.write_text("")
        self.edge.write_text("")
        self.cycle()
        with self.api.open("a") as stream:
            stream.write(self.api_line())
        with self.edge.open("a") as stream:
            stream.write(self.edge_line())
        self.cycle()
        text = self.out.read_text()
        samples(text)
        families = {re.match(r"(\w+?)(?:_bucket|_sum|_count)?[{ ]", line).group(1) for line in text.splitlines()
                    if line and not line.startswith("#")}
        for family in families:
            self.assertIn(f"# TYPE {family} ", text, family)


class OpsCase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        (self.tmp / "state/nginx").mkdir(parents=True)
        self.out = self.tmp / "out/ops.prom"
        self.backup = self.tmp / "gdrive-sync.json"
        self.mod = load("ops", "stayflow-ops-exporter.py", STAYFLOW_STATE_DIR=str(self.tmp / "state"),
                        STAYFLOW_BACKUP_STATE=str(self.backup), STAYFLOW_OPS_OUTPUT=str(self.out))
        self.world = self.tmp / "containers.json"
        bin_dir = self.tmp / "bin"
        bin_dir.mkdir()
        stub = bin_dir / "docker"
        stub.write_text(textwrap.dedent(f'''\
            #!/usr/bin/env python3
            import json, sys
            world = json.load(open("{self.world}"))
            name = sys.argv[-1]
            if name not in world:
                sys.exit(1)
            c = world[name]
            print(c["status"], c.get("health", "-"), c["image"])
            '''))
        stub.chmod(0o755)
        saved = os.environ["PATH"]
        os.environ["PATH"] = f"{bin_dir}:{saved}"
        self.addCleanup(os.environ.__setitem__, "PATH", saved)
        self.containers({})

    def containers(self, world):
        self.world.write_text(json.dumps(world))

    def state_file(self, color):
        (self.tmp / "state/nginx/upstream.conf").write_text(
            f'map "" $stayflow_live_backend {{ default stayflow-backend-{color}:8080; }}\n'
            f'map "" $stayflow_idle_backend {{ default stayflow-backend-other:8080; }}\n')

    def run_exporter(self, now=1_800_000_000.0):
        self.mod.OUTPUT = self.out
        self.mod.write_atomic(self.out, self.mod.render(now))
        return samples(self.out.read_text())


DIGEST = "ab12cd34ef56" + "0" * 52


class LiveColorTests(OpsCase):
    def image(self, digest=DIGEST):
        return f"registry/stayflow-backend@sha256:{digest}"

    def test_the_state_file_decides_the_live_color_and_the_digest_prefix_is_the_version(self):
        self.state_file("green")
        self.containers({"stayflow-backend-green": {"status": "running", "health": "healthy", "image": self.image()},
                         "stayflow-backend-blue": {"status": "running", "health": "healthy", "image": self.image("1" * 64)}})
        (self.tmp / "state/idle.since").write_text("1799999000\n")
        parsed = self.run_exporter()
        self.assertEqual(value(parsed, "stayflow_live_color", color="green", version="ab12cd34ef56", mode="bluegreen"), 1)
        self.assertEqual(value(parsed, "stayflow_spare_clock_start_timestamp_seconds"), 1799999000)
        self.assertEqual(value(parsed, "stayflow_backend_color_state", color="green", role="live", version="ab12cd34ef56",
                               state="healthy"), 1)
        self.assertEqual(value(parsed, "stayflow_backend_color_state", color="blue", role="idle", version="1" * 12,
                               state="healthy"), 1)

    def test_before_the_cutover_the_single_running_color_is_live_in_manual_mode(self):
        self.containers({"stayflow-backend-blue": {"status": "running", "health": "healthy", "image": self.image()}})
        parsed = self.run_exporter()
        self.assertEqual(value(parsed, "stayflow_live_color", color="blue", version="ab12cd34ef56", mode="manual"), 1)
        self.assertNotIn("stayflow_spare_clock_start_timestamp_seconds", {name for name, _ in parsed})

    def test_two_running_colors_without_a_state_file_is_ambiguous_so_nothing_is_exported(self):
        self.containers({"stayflow-backend-blue": {"status": "running", "health": "healthy", "image": self.image()},
                         "stayflow-backend-green": {"status": "running", "health": "healthy", "image": self.image()}})
        self.assertNotIn("stayflow_live_color", {name for name, _ in self.run_exporter()})

    def test_no_container_and_no_state_file_exports_no_live_color(self):
        self.assertNotIn("stayflow_live_color", {name for name, _ in self.run_exporter()})

    def test_an_unreadable_state_file_is_not_mistaken_for_the_manual_mode(self):
        (self.tmp / "state/nginx/upstream.conf").write_text("garbage\n")
        self.containers({"stayflow-backend-blue": {"status": "running", "health": "healthy", "image": self.image()}})
        self.assertNotIn("stayflow_live_color", {name for name, _ in self.run_exporter()})

    def test_states_use_the_vocabulary_of_lib_sh(self):
        for status, health, expected in (("running", "healthy", "healthy"), ("running", "starting", "starting"),
                                         ("running", "unhealthy", "unhealthy"), ("exited", "-", "stopped")):
            with self.subTest(status=status, health=health):
                self.state_file("blue")
                self.containers({"stayflow-backend-blue": {"status": status, "health": health, "image": self.image()}})
                parsed = self.run_exporter()
                self.assertEqual(value(parsed, "stayflow_backend_color_state", color="blue", role="live",
                                       version="ab12cd34ef56", state=expected), 1)

    def test_an_image_with_a_tag_and_no_digest_reports_the_tag(self):
        self.containers({"stayflow-backend-blue": {"status": "running", "health": "healthy", "image": "r.test:3000/x/stayflow-backend:v1"}})
        self.assertEqual(value(self.run_exporter(), "stayflow_live_color", color="blue", version="v1", mode="manual"), 1)


class DockerCallTests(OpsCase):
    def test_each_color_is_inspected_exactly_once_per_run_in_every_mode(self):
        calls = self.tmp / "calls.log"
        stub = self.tmp / "bin/docker"
        stub.write_text(stub.read_text().replace("import json, sys", f"import json, sys\nopen({str(calls)!r}, 'a').write(sys.argv[-1] + '\\n')"))
        for world, state in (({"stayflow-backend-blue": {"status": "running", "health": "healthy", "image": "r/x:1"}}, None),
                             ({}, None), ({"stayflow-backend-blue": {"status": "running", "image": "r/x:1"},
                                           "stayflow-backend-green": {"status": "running", "image": "r/x:1"}}, "green")):
            calls.write_text("")
            self.containers(world)
            if state:
                self.state_file(state)
            self.run_exporter()
            inspected = calls.read_text().split()
            self.assertEqual(sorted(inspected), ["stayflow-backend-blue", "stayflow-backend-green"], world)
            self.assertLessEqual(len(inspected), self.mod.MAX_DOCKER_CALLS)


class BackupTests(OpsCase):
    @staticmethod
    def run_entry(status, finished):
        return {"status": status, "startedAt": "2026-11-03T13:00:00.000Z", "finishedAt": finished}

    def write(self, history, last=None):
        self.backup.write_text(json.dumps({"status": "success", "lastRun": last or history[-1],
                                           "folders": [{"history": history, "lastRun": last or history[-1]}]}))

    def test_the_last_success_is_the_newest_successful_finish_even_after_a_failure(self):
        self.write([self.run_entry("success", "2026-11-03T05:31:00.000Z"), self.run_entry("success", "2026-11-03T14:03:50.858Z"),
                    self.run_entry("failed", "2026-11-03T20:00:10.000Z")])
        parsed = self.run_exporter()
        self.assertEqual(value(parsed, "stayflow_backup_last_success_timestamp_seconds"), 1793714631)
        self.assertEqual(value(parsed, "stayflow_backup_last_run_success"), 0)

    def test_a_missing_or_corrupt_state_file_exports_nothing_rather_than_zero(self):
        for content in (None, "{not json", "{}"):
            with self.subTest(content=content):
                if content is None:
                    self.backup.unlink(missing_ok=True)
                else:
                    self.backup.write_text(content)
                names = {name for name, _ in self.run_exporter()}
                self.assertNotIn("stayflow_backup_last_success_timestamp_seconds", names)
                self.assertNotIn("stayflow_backup_last_run_success", names)
                self.assertIn("stayflow_ops_exporter_last_success_timestamp_seconds", names)

    def test_only_failures_means_no_last_success_but_a_failed_last_run(self):
        self.write([self.run_entry("failed", "2026-11-03T20:00:10.000Z")])
        parsed = self.run_exporter()
        self.assertNotIn("stayflow_backup_last_success_timestamp_seconds", {name for name, _ in parsed})
        self.assertEqual(value(parsed, "stayflow_backup_last_run_success"), 0)

    def test_the_real_layout_of_the_host_file_is_understood(self):
        """Shape and status strings copied from /opt/productserver-backup/runtime/data/gdrive-sync.json (2026-11-04)."""
        def run(status, started, finished, exit_code, trigger="scheduler"):
            return {"id": "00000000-0000-0000-0000-000000000000", "folderId": "product-server-data", "mode": "run",
                    "trigger": trigger, "status": status, "fileCount": 19, "startedAt": started, "finishedAt": finished,
                    "exitCode": exit_code, "signal": None, "error": None, "snapshot": "9db32feb"}
        history = [run("success", "2026-11-03T05:30:00.000Z", "2026-11-03T05:31:36.153Z", 0),
                   run("failed", "2026-11-03T08:00:00.000Z", "2026-11-03T08:01:00.000Z", None),
                   run("stopped", "2026-11-03T09:00:00.000Z", "2026-11-03T09:01:00.000Z", None),
                   run("success", "2026-11-03T13:38:57.680Z", "2026-11-03T14:03:50.858Z", 0, "deployment-watch")]
        self.backup.write_text(json.dumps({
            "config": {"remoteName": "x", "scheduleDefaults": {"enabled": False}}, "status": "success",
            "lastRun": history[-1], "nextRun": "2026-11-04T05:30:00.000Z",
            "folders": [{"id": "product-server-data", "enabled": True, "lastRun": history[-1], "history": history,
                         "createdAt": "2026-08-11T09:57:11.642Z"}], "updatedAt": "2026-11-03T20:00:32.118Z"}))
        parsed = self.run_exporter()
        self.assertEqual(value(parsed, "stayflow_backup_last_success_timestamp_seconds"), 1793714631)
        self.assertEqual(value(parsed, "stayflow_backup_last_run_success"), 1)

    def test_stopped_and_unknown_statuses_and_other_modes_never_count_as_a_backup(self):
        base = {"startedAt": "2026-11-03T13:00:00.000Z", "finishedAt": "2026-11-03T14:00:00.000Z"}
        for run in ({**base, "status": "stopped"}, {**base, "status": "running"}, {**base, "status": "ok"},
                    {**base, "status": "success", "mode": "dry-run"}, {**base, "status": "success", "finishedAt": None}):
            with self.subTest(run=run):
                self.write([run])
                names = {name for name, _ in self.run_exporter()}
                self.assertNotIn("stayflow_backup_last_success_timestamp_seconds", names)

    def test_the_backup_tool_state_is_never_modified(self):
        self.write([self.run_entry("success", "2026-11-03T14:03:50.858Z")])
        before = self.backup.read_bytes(), self.backup.stat().st_mtime_ns
        self.run_exporter()
        self.assertEqual((self.backup.read_bytes(), self.backup.stat().st_mtime_ns), before)


class FilesTests(unittest.TestCase):
    def test_the_access_log_names_the_color_and_only_for_proxied_requests(self):
        conf = (NGINX / "conf.d/stayflow.conf").read_text()
        self.assertIn('"color":"$stayflow_color"', conf)
        self.assertIn('map "$stayflow_upstream_name|$upstream_status" $stayflow_color', conf)
        self.assertIn("set $stayflow_upstream_name $stayflow_live_backend;", conf)
        self.assertIn("set $stayflow_upstream_name $stayflow_idle_backend;", conf)
        self.assertEqual(conf.count("set $stayflow_upstream_name"), 3)

    def test_the_color_regex_accepts_blue_and_green_with_a_status_and_nothing_else(self):
        conf = (NGINX / "conf.d/stayflow.conf").read_text()
        pattern = re.search(r"~(\S+) \$stayflow_color_name;", conf).group(1)
        regex = re.compile(pattern.replace("(?<stayflow_color_name>", "(?P<c>"))
        self.assertEqual(regex.search("stayflow-backend-green:8080|200").group("c"), "green")
        self.assertEqual(regex.search("bgr-backend-blue:8080|502").group("c"), "blue")
        self.assertIsNone(regex.search("stayflow-backend-blue:8080|"))
        self.assertIsNone(regex.search("stayflow-backend-blue:8080|-"))
        self.assertIsNone(regex.search("stayflow-backend-red:8080|200"))

    def test_the_log_stays_parseable_by_logstats_with_the_new_field(self):
        spec = importlib.util.spec_from_file_location("logstats", PRODUCTION / "backend/logstats.py")
        logstats = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(logstats)
        line = json.dumps({"ts": 1.0, "status": 502, "method": "GET", "path": "/api/x", "rt": 0.1, "us": "502",
                           "lis": "public", "color": "green"})
        self.assertEqual(logstats.parse(line)["status"], 502)

    def test_the_systemd_timer_runs_the_exporter_under_the_hardening_of_the_other_host_collectors(self):
        unit = (MONITORING / "systemd/stayflow-ops-metrics.service").read_text()
        for needle in ("ProtectSystem=strict", "NoNewPrivileges=yes", "MemoryMax=", "CPUQuota=", "TimeoutStartSec=",
                       "ReadWritePaths=/var/lib/observe-host/metrics"):
            self.assertIn(needle, unit)
        self.assertIn("stayflow-ops-metrics.service", (MONITORING / "systemd/stayflow-ops-metrics.timer").read_text())

    def test_the_service_timeout_exceeds_the_worst_case_of_its_docker_calls(self):
        ops = load("ops_timeout", "stayflow-ops-exporter.py")
        timeout = int(re.search(r"^TimeoutStartSec=(\d+)$", (MONITORING / "systemd/stayflow-ops-metrics.service").read_text(),
                                re.M).group(1))
        worst = ops.MAX_DOCKER_CALLS * ops.DOCKER_TIMEOUT
        self.assertGreater(timeout, worst + 10, f"worst case is {worst}s of docker calls")


class GrafanaFilesTests(unittest.TestCase):
    grafana = MONITORING / "grafana"

    def test_the_dashboard_keeps_the_uid_other_dashboards_link_to_and_every_query_names_a_known_datasource(self):
        dash = json.loads((self.grafana / "stayflow-production.json").read_text())
        self.assertEqual(dash["uid"], "stayflow-production")
        self.assertEqual(dash["title"], "StayFlow · Production")

        def queries(panels):
            for panel in panels:
                yield from panel.get("targets", [])
                yield from queries(panel.get("panels", []))
        found = list(queries(dash["panels"]))
        self.assertGreater(len(found), 20)
        for target in found:
            self.assertIn(target["datasource"]["uid"], ("prometheus", "loki"), target)
            self.assertTrue(target["expr"].strip())
        loki_panels = {panel["title"] for panel in dash["panels"] if panel.get("datasource", {}).get("uid") == "loki"}
        self.assertEqual(loki_panels, {"WARN và ERROR mỗi 5 phút", "Lỗi nhiều nhất (exception và logger)", "Log lỗi backend (ERROR + stack trace)"})
        for panel in dash["panels"]:
            expected = "loki" if panel["title"] in loki_panels else "prometheus"
            for target in panel.get("targets", []):
                self.assertEqual(target["datasource"]["uid"], expected, panel["title"])

    def test_the_dashboard_has_the_approved_rows_in_order_and_neither_the_old_panels_nor_the_second_wave_row(self):
        dash = json.loads((self.grafana / "stayflow-production.json").read_text())
        titles = [panel["title"] for panel in dash["panels"]]
        self.assertNotIn("Chi tiết khác (từ bảng cũ)", titles)
        self.assertFalse([title for title in titles if title.startswith("Đợt 2")])
        rows = [panel for panel in dash["panels"] if panel["type"] == "row"]
        self.assertEqual([row["title"] for row in rows],
                         ["Tổng quan", "Lưu lượng", "Độ chậm & lỗi", "Lỗi chi tiết", "Blue/Green", "Backend & DB", "Nghiệp vụ"])
        ys = [row["gridPos"]["y"] for row in rows]
        self.assertEqual(ys, sorted(ys))
        self.assertEqual(len(ys), len(set(ys)))

    def test_the_panels_fill_each_row_edge_to_edge_without_overlap_and_ids_are_unique(self):
        dash = json.loads((self.grafana / "stayflow-production.json").read_text())
        ids = [panel["id"] for panel in dash["panels"]]
        self.assertEqual(len(ids), len(set(ids)))
        by_y = {}
        for panel in dash["panels"]:
            if panel["type"] != "row":
                by_y.setdefault(panel["gridPos"]["y"], []).append(panel["gridPos"])
        for y, cells in by_y.items():
            with self.subTest(y=y):
                cells.sort(key=lambda cell: cell["x"])
                self.assertEqual(cells[0]["x"], 0)
                for left, right in zip(cells, cells[1:]):
                    self.assertEqual(left["x"] + left["w"], right["x"])
                self.assertEqual(cells[-1]["x"] + cells[-1]["w"], 24)
                self.assertEqual(len({cell["h"] for cell in cells}), 1, "panels of one band share a height")

    def test_the_variables_are_hotel_app_color_and_a_log_search_and_each_one_is_used_by_a_query(self):
        dash = json.loads((self.grafana / "stayflow-production.json").read_text())
        variables = {variable["name"]: variable for variable in dash["templating"]["list"]}
        self.assertEqual(list(variables), ["hotel", "app", "color", "search"])
        self.assertEqual([variables[name]["label"] for name in variables], ["Khách sạn", "App", "Màu", "Tìm trong log"])
        text = json.dumps(self.dashboard_queries())
        self.assertEqual((variables["search"]["type"], variables["search"]["query"]), ("textbox", ""))
        self.assertIn("${search:regex}", text)
        for name, variable in variables.items():
            if name == "search":
                continue
            with self.subTest(variable=name):
                self.assertTrue(variable["includeAll"] and variable["multi"])
                self.assertEqual(variable["allValue"], ".*")
                self.assertIn(f"${name}", text)
                self.assertIn('job=\\"stayflow-backend\\"', json.dumps(variable["query"]))

    # Every backend/DB series the dashboard reads must be one the backend contract (metrics endpoint) or a standard
    # binder/exporter defines: a typo would draw an empty panel forever instead of failing.
    BACKEND_METRICS = {
        "http_server_requests_seconds_count", "http_server_requests_seconds_bucket", "stayflow_exceptions_total",
        "stayflow_sse_connections", "stayflow_voice_rooms_active", "stayflow_users_online", "stayflow_accommodations_active",
        "stayflow_accommodation_requests_total", "stayflow_accommodation_info", "stayflow_checkins_total", "stayflow_checkouts_total",
        "stayflow_tasks_sla_overdue", "stayflow_push_deliveries_total", "stayflow_mail_deliveries_total",
        "stayflow_chat_messages_total", "stayflow_client_errors_total", "jvm_memory_used_bytes", "jvm_memory_max_bytes",
        "jvm_gc_pause_seconds_sum", "jvm_gc_pause_seconds_count", "jvm_gc_pause_seconds_max", "hikaricp_connections_active",
        "hikaricp_connections_pending", "hikaricp_connections_max"}
    POSTGRES_METRICS = {"stayflow_pg_table_size_bytes", "pg_stat_activity_count", "pg_database_size_bytes",
                        "stayflow_pg_statement_calls_total", "stayflow_pg_statement_seconds_total"}

    def test_every_backend_and_database_series_in_the_dashboard_and_alerts_is_a_known_one(self):
        group = json.loads((self.grafana / "stayflow-alert-rules.json").read_text())
        exprs = [expr for exprs in self.dashboard_queries().values() for expr in exprs]
        exprs += [rule["data"][0]["model"]["expr"] for rule in group["rules"]]
        seen = {"stayflow-backend": set(), "stayflow-postgres": set()}
        for expr in exprs:
            for name, job in re.findall(r'([a-zA-Z_:][a-zA-Z0-9_:]*)\{[^}]*job="(stayflow-backend|stayflow-postgres)"', expr):
                seen[job].add(name)
        self.assertLessEqual(seen["stayflow-backend"], self.BACKEND_METRICS)
        self.assertLessEqual(seen["stayflow-postgres"], self.POSTGRES_METRICS)
        # every contract metric the dashboard promises is drawn somewhere
        self.assertEqual(seen["stayflow-backend"] - {"stayflow_tasks_open"}, self.BACKEND_METRICS)
        self.assertEqual(seen["stayflow-postgres"], self.POSTGRES_METRICS)

    def test_the_api_panels_read_micrometer_and_no_api_number_is_measured_twice(self):
        queries = self.dashboard_queries()
        edge_panels = {title for title, exprs in queries.items() if any("stayflow_edge_" in expr for expr in exprs)}
        self.assertEqual(edge_panels, {"Request/phút", "Lỗi 5xx 1h", "p95"})        # nginx only where Micrometer has no twin
        self.assertFalse([title for title, exprs in queries.items() if any(re.search(r"stayflow_api_", e) for e in exprs)])
        for title in ("Requests/giây theo app", "Phân bố độ chậm", "Độ chậm p50 / p95 / p99", "API chậm nhất",
                      "5xx % theo màu", "p95 theo màu"):
            with self.subTest(panel=title):
                for expr in queries[title]:
                    self.assertIn("http_server_requests_seconds_", expr)
                    self.assertIn('uri!~".*/stream"', expr)                          # an SSE stream's time is its connection time
        # the Blue/Green panels split by the color the relay put on the series, never by an exporter label
        for title in ("5xx % theo màu", "p95 theo màu"):
            self.assertIn("by (color", queries[title][0])

    def test_directly_scraped_panels_are_not_gated_by_a_textfile_heartbeat(self):
        for title, exprs in self.dashboard_queries().items():
            for expr in exprs:
                if 'job="stayflow-backend"' in expr or 'job="stayflow-postgres"' in expr:
                    with self.subTest(panel=title):
                        self.assertNotIn("last_success_timestamp", expr)

    def test_the_slow_sql_panel_says_why_it_is_empty_until_the_cutover(self):
        panels = {panel["title"]: panel for panel in json.loads((self.grafana / "stayflow-production.json").read_text())["panels"]}
        panel = panels["SQL chậm nhất (pg_stat_statements)"]
        self.assertIn("cutover", panel["fieldConfig"]["defaults"]["noValue"])
        self.assertIn("pg_stat_statements", panel["fieldConfig"]["defaults"]["noValue"])
        self.assertIn("stayflow_pg_statement_seconds_total", panel["targets"][0]["expr"])

    def test_no_panel_shows_a_placeholder_number(self):
        for panel in json.loads((self.grafana / "stayflow-production.json").read_text())["panels"]:
            with self.subTest(panel=panel["title"]):
                self.assertNotRegex(json.dumps(panel.get("fieldConfig", {})), r'"(noValue|text)": "\d')
                for target in panel.get("targets", []):
                    self.assertNotRegex(target["expr"].strip(), r"^[-+]?\d+(\.\d+)?$")

    def test_every_alert_has_a_unique_uid_a_vietnamese_summary_and_a_bounded_evaluation(self):
        group = json.loads((self.grafana / "stayflow-alert-rules.json").read_text())
        self.assertEqual(group["folderUid"], "central-product")
        uids = [rule["uid"] for rule in group["rules"]]
        self.assertEqual(len(uids), len(set(uids)))
        for rule in group["rules"]:
            with self.subTest(rule=rule["title"]):
                self.assertEqual(rule["data"][0]["datasourceUid"], "prometheus")
                self.assertIn(rule["noDataState"], ("OK", "Alerting"))
                self.assertIn(rule["labels"]["severity"], ("warning", "critical"))
                self.assertTrue(rule["annotations"]["summary"])
                self.assertIn(rule["uid"], rule["annotations"]["rule_url"])

    def rule(self, title):
        group = json.loads((self.grafana / "stayflow-alert-rules.json").read_text())
        return next(rule for rule in group["rules"] if rule["title"] == title)

    def test_the_5xx_alert_has_an_edge_and_an_api_branch_with_the_rollback_bar_of_watch_sh(self):
        expr = self.rule("StayFlowHigh5xx")["data"][0]["model"]["expr"]
        branches = expr.split(" or ")
        self.assertEqual(len(branches), 2)
        for branch, source, metric in zip(branches, ("edge", "api"), ("stayflow_edge_requests_total", "stayflow_api_requests_total")):
            with self.subTest(source=source):
                self.assertIn(f'"src", "{source}"', branch)
                self.assertIn(f'{metric}{{job="prod-node",class="5xx"}}[1h]', branch)
                self.assertIn(f'{metric}{{job="prod-node"}}[1h])) >= 50', branch)      # at least 50 requests over 1h
                self.assertIn(") >= 2,", branch)                                        # at least 2%, as watch.sh
        # the same visitor filter as logstats.py / watch.sh is applied by the exporter that feeds the api branch
        self.assertEqual(self.rule("StayFlowHigh5xx")["data"][1]["model"]["conditions"][0]["evaluator"]["type"], "gt")

    def test_the_api_branch_counts_what_logstats_counts(self):
        spec = importlib.util.spec_from_file_location("logstats_filter", PRODUCTION / "backend/logstats.py")
        logstats = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(logstats)
        exporter = load("traffic_filter", "stayflow-traffic-exporter.py")
        self.assertEqual(exporter.VISITOR_LISTENERS, logstats.VISITOR_LISTENERS)
        self.assertEqual(tuple(exporter.EXCLUDED_PREFIXES), tuple(logstats.EXCLUDED_PREFIXES))

    def test_a_missing_backup_metric_alerts_instead_of_going_silent(self):
        rule = self.rule("StayFlowBackupTooOld")
        self.assertEqual(rule["noDataState"], "Alerting")
        self.assertIn("stayflow_backup_last_success_timestamp_seconds", rule["data"][0]["model"]["expr"])

    def test_every_alert_that_watches_for_missing_data_alerts_on_it(self):
        for title in ("StayFlowSiteDown", "StayFlowTrafficMetricsStale", "StayFlowOpsMetricsStale", "StayFlowEdgeLogMissing",
                      "StayFlowBackupTooOld"):
            with self.subTest(rule=title):
                self.assertEqual(self.rule(title)["noDataState"], "Alerting")

    def test_host_constants_are_placeholders_in_git(self):
        for name in ("stayflow-alert-rules.json", "telegram-contact-point.yml"):
            text = (self.grafana / name).read_text()
            self.assertIsNone(re.search(r"\b100\.\d{1,3}\.\d{1,3}\.\d{1,3}\b", text), name)       # tailnet addresses
            self.assertIsNone(re.search(r"-100\d{8,}", text), name)                                # Telegram chat ids
        rules = (self.grafana / "stayflow-alert-rules.json").read_text()
        for placeholder in ("@GRAFANA_URL@", "@PROD_SERVER_IP@"):
            self.assertIn(placeholder, rules)
        self.assertIn("@TELEGRAM_CHAT_ID@", (self.grafana / "telegram-contact-point.yml").read_text())

    def test_the_readme_says_where_the_real_values_and_the_install_steps_live(self):
        readme = (PRODUCTION / "README.md").read_text()
        section = readme[readme.index("## Giám sát (Grafana)"):readme.index("## CD: Prod seal và main")]
        for needle in ("@GRAFANA_URL@", "@PROD_SERVER_IP@", "@TELEGRAM_CHAT_ID@", "rules.json", "provisioning/alerting/telegram.yml",
                       "backend-log-links.timer", "HARD LINK", "stayflow-nginx.json.log", "update-backend-log-links.sh",
                       "/opt/monitoring-exporters/", "compose-stayflow-traffic-metrics.yml"):
            self.assertIn(needle, section)

    def test_the_compose_service_for_the_traffic_exporter_is_hardened_and_mounts_the_log_directory(self):
        text = (MONITORING / "prod/compose-stayflow-traffic-metrics.yml").read_text()
        for needle in ("read_only: true", "cap_drop: [ALL]", "no-new-privileges:true", "mem_limit: 64m",
                       "/var/log/nginx:/var/log/nginx:ro", "/opt/monitoring-exporters/alloy/backend-logs:/var/log/backend-container-logs:ro"):
            self.assertIn(needle, text)
        # the directory, not the file, is mounted: a re-created hard link must stay visible
        self.assertNotIn("stayflow-nginx.json.log:", text)

    # ---- Lỗi chi tiết: error lines of the backend, from Loki
    def panels_by_title(self):
        return {panel["title"]: panel for panel in json.loads((self.grafana / "stayflow-production.json").read_text())["panels"]}

    def test_the_error_logs_panel_is_bounded_newest_first_one_line_per_event_with_the_stack_trace_on_expand(self):
        panel = self.panels_by_title()["Log lỗi backend (ERROR + stack trace)"]
        target = panel["targets"][0]
        self.assertEqual(panel["type"], "logs")
        self.assertLessEqual(target["maxLines"], 200)                                  # a line limit on every query
        self.assertEqual(panel["options"]["sortOrder"], "Descending")
        self.assertFalse(panel["options"]["wrapLogMessage"])                          # one line per event
        self.assertIn('service_name="stayflow", job="backend"', target["expr"])
        self.assertIn("${color:regex}", target["expr"])                                # filtered by the Màu variable
        self.assertIn("${search:regex}", target["expr"])                               # and by the free-text variable
        self.assertRegex(target["expr"], r'\|~ "\^\\\\S\+\\\\s\+ERROR\\\\s"')       # header line of an ERROR event: Alloy joined the frames
        self.assertNotIn("stage.", target["expr"])
        # the search still reads the whole event; the row shows its first line, the expanded row the whole stack trace
        self.assertLess(target["expr"].index("${search:regex}"), target["expr"].index("label_format"))
        self.assertIn('label_format stack_trace="{{ __line__ }}"', target["expr"])
        self.assertIn('line_format "{{ regexReplaceAll \\"(?s)\\\\n.*\\" __line__ \\"\\" }}"', target["expr"])
        self.assertTrue(panel["options"]["enableLogDetails"])
        self.assertIn("stack_trace", panel["description"])
        for words in ("dữ liệu cá nhân", "Tối đa 200"):
            self.assertIn(words, panel["description"])

    def test_the_error_row_counts_by_exception_and_logger_and_warn_versus_error_per_five_minutes(self):
        panels = self.panels_by_title()
        top = panels["Lỗi nhiều nhất (exception và logger)"]["targets"][0]
        self.assertTrue(top["instant"] if "instant" in top else top["queryType"] == "instant")
        self.assertTrue(top["expr"].startswith("topk(15, sum by (logger, exception)"))   # bounded: 15 groups
        self.assertIn("(?P<exception>", top["expr"])
        levels = panels["WARN và ERROR mỗi 5 phút"]["targets"]
        self.assertEqual([t["legendFormat"] for t in levels], ["ERROR", "WARN"])
        for target in levels:
            self.assertIn("[5m]", target["expr"])
            self.assertEqual(target["step"], "5m")

    def test_data_links_open_the_logs_panel_prefiltered_and_the_client_error_panel_says_why_it_has_no_log_lines(self):
        panels = self.panels_by_title()
        logs_id = panels["Log lỗi backend (ERROR + stack trace)"]["id"]
        links = []
        for title in ("Lỗi 5xx 1h", "5xx % theo màu", "Lỗi theo loại", "Lỗi nhiều nhất (exception và logger)"):
            panel = panels[title]
            found = list(panel["fieldConfig"]["defaults"].get("links", []))
            for override in panel["fieldConfig"]["overrides"]:
                for prop in override["properties"]:
                    if prop["id"] == "links":
                        found += prop["value"]
            self.assertTrue(found, title)
            links += found
        for link in links:
            self.assertIn(f"viewPanel=panel-{logs_id}", link["url"])
            self.assertTrue(link["url"].startswith("/d/stayflow-production/"), "an in-dashboard link, no external host")
        by_exception = [link["url"] for link in links if "var-search=${__value.text:percentencode}" in link["url"]]
        self.assertGreaterEqual(len(by_exception), 3)                                  # class (x2) and logger
        self.assertTrue(any("${__url_time_range}" in url for url in by_exception))      # the time range travels with the click
        self.assertTrue(any("from=now-1h&to=now" in link["url"] for link in links))     # nginx 5xx tile = its own hour
        description = panels["Lỗi phía ứng dụng"]["description"]
        self.assertIn("riêng tư", description)
        self.assertIn("không lưu nội dung", description)

    # ---- the manual blue/green switch
    def test_the_switch_table_posts_only_to_the_central_gateway_with_a_confirmation_on_every_action(self):
        panel = self.panels_by_title()["Chuyển màu tay (Admin)"]
        actions = [prop["value"] for override in panel["fieldConfig"]["overrides"] for prop in override["properties"] if prop["id"] == "actions"]
        self.assertEqual(len(actions), 1)
        self.assertEqual([action["title"] for action in actions[0]], ["Kiểm tra", "Chuyển khách"])
        for action in actions[0]:
            with self.subTest(action=action["title"]):
                self.assertEqual(action["type"], "fetch")
                self.assertTrue(action["confirmation"])
                self.assertEqual(action["fetch"]["method"], "POST")
                self.assertEqual(action["fetch"]["body"], '{"to":"${__data.fields.color}"}')
                self.assertIn(["X-Observe-Action", "1"], action["fetch"]["headers"])
                self.assertRegex(action["fetch"]["url"], r"^http://100\.95\.210\.7:13300/bluegreen/(check|switch)$")
        self.assertIn("Chuyển khách sang ${__data.fields.color}?", actions[0][1]["confirmation"])
        self.assertIn("Admin", panel["description"])

    def test_the_switch_result_table_shows_only_the_viewers_own_actions_from_the_production_audit_file(self):
        panel = self.panels_by_title()["Kết quả chuyển màu của bạn · Refresh để cập nhật"]
        expr = panel["targets"][0]["expr"]
        self.assertIn('stayflow_bluegreen_action_seconds{job="prod-node",actor_id="${__user.id}"}', expr)
        self.assertTrue(expr.startswith("topk(5, "))
        for hidden in ("actor", "actor_id", "event", "instance", "job"):
            self.assertTrue(panel["transformations"][0]["options"]["excludeByName"][hidden], hidden)

    def dashboard_queries(self):
        dash = json.loads((self.grafana / "stayflow-production.json").read_text())
        out = {}

        def walk(panels):
            for panel in panels:
                if panel.get("type") != "row":
                    out[panel["title"]] = [t["expr"] for t in panel.get("targets", [])]
                walk(panel.get("panels", []))
        walk(dash["panels"])
        return out

    def test_a_dead_exporter_makes_its_panels_empty_instead_of_flat(self):
        traffic_gate = "stayflow_traffic_exporter_last_success_timestamp_seconds"
        ops_gate = "stayflow_ops_exporter_last_success_timestamp_seconds"
        queries = self.dashboard_queries()
        for title, exprs in queries.items():
            for expr in exprs:
                uses_traffic = bool(re.search(r"stayflow_(edge|api)_", expr))
                uses_ops = bool(re.search(r"stayflow_(live_color|backend_color_state|backup_|spare_clock)", expr))
                if title == "Dữ liệu cũ?":
                    continue                                    # it is the indicator: it reads the heartbeats themselves
                with self.subTest(panel=title, expr=expr[:60]):
                    if uses_traffic:
                        self.assertRegex(expr, rf"and on\(\) \(time\(\) - {traffic_gate}\{{job=\"prod-node\"\}} < \d+\)$")
                    if uses_ops:
                        self.assertRegex(expr, rf"and on\(\) \(time\(\) - {ops_gate}\{{job=\"prod-node\"\}} < \d+\)$")
        for title in ("Màu đang chạy", "Backup gần nhất", "Các màu backend", "Chuyển màu gần nhất"):
            self.assertTrue(any(ops_gate in e for e in queries[title]), title)
        for title in ("Request/phút", "Lỗi 5xx 1h", "p95"):
            self.assertTrue(any(traffic_gate in e for e in queries[title]), title)
        self.assertEqual(len(queries["Dữ liệu cũ?"]), 2)

    def test_the_stale_threshold_is_longer_than_a_normal_cycle_of_both_exporters(self):
        text = (self.grafana / "stayflow-production.json").read_text()
        threshold = int(re.search(r"< (\d+)\)", text).group(1))
        self.assertGreaterEqual(threshold, 4 * 15)                 # traffic exporter cycle is 15 s
        self.assertGreaterEqual(threshold, 4 * 30)                 # ops timer is 30 s

    def test_the_heap_alert_compares_used_heap_with_the_old_generation_max_for_ten_minutes(self):
        rule = self.rule("StayFlowJvmHeapHigh")
        expr = rule["data"][0]["model"]["expr"]
        self.assertIn('sum by (color) (jvm_memory_used_bytes{job="stayflow-backend",area="heap"})', expr)
        self.assertIn('max by (color) (jvm_memory_max_bytes{job="stayflow-backend",area="heap"})', expr)   # young pools report max -1
        self.assertEqual((rule["for"], rule["noDataState"]), ("10m", "OK"))
        self.assertEqual(rule["data"][1]["model"]["conditions"][0]["evaluator"], {"params": [90], "type": "gt"})

    def test_the_hikari_alert_fires_on_any_waiting_connection_held_five_minutes(self):
        rule = self.rule("StayFlowHikariPending")
        self.assertIn('hikaricp_connections_pending{job="stayflow-backend"}', rule["data"][0]["model"]["expr"])
        self.assertEqual((rule["for"], rule["data"][1]["model"]["conditions"][0]["evaluator"]), ("5m", {"params": [0], "type": "gt"}))

    def test_the_delivery_alert_has_a_push_and_a_mail_branch_over_30_minutes_with_ten_sends_at_least(self):
        rule = self.rule("StayFlowDeliveryFailures")
        branches = rule["data"][0]["model"]["expr"].split(" or ")
        self.assertEqual(len(branches), 2)
        for branch, channel, family in zip(branches, ("push", "mail"), ("push", "mail")):
            with self.subTest(channel=channel):
                self.assertIn(f'"channel", "{channel}"', branch)
                self.assertIn(f'stayflow_{family}_deliveries_total{{job="stayflow-backend",result="failed"}}[30m]', branch)
                self.assertIn(f'stayflow_{family}_deliveries_total{{job="stayflow-backend"}}[30m])) >= 10', branch)
                self.assertIn(") > 20,", branch)
        self.assertEqual(rule["data"][1]["model"]["conditions"][0]["evaluator"], {"params": [20], "type": "gt"})

    def test_the_client_error_alert_needs_both_a_floor_and_a_multiple_of_the_apps_own_baseline(self):
        rule = self.rule("StayFlowClientErrorSpike")
        expr = rule["data"][0]["model"]["expr"]
        self.assertIn("sum by (client)", expr)
        self.assertIn("[15m]", expr)
        self.assertIn("> 3 *", expr)                                  # more than 3 times the usual rate
        self.assertIn("[6h] offset 15m", expr)                        # ... measured over the 6 hours before the window
        self.assertIn("* 0) / 24", expr)                              # an app without history has a zero baseline, so it can alert
        self.assertEqual(rule["data"][1]["model"]["conditions"][0]["evaluator"], {"params": [20], "type": "gt"})   # and at least 20 errors

    def test_the_new_rules_route_like_the_others_and_stay_quiet_while_the_backend_has_no_metrics(self):
        group = json.loads((self.grafana / "stayflow-alert-rules.json").read_text())
        self.assertEqual(len(group["rules"]), 12)
        for title in ("StayFlowJvmHeapHigh", "StayFlowHikariPending", "StayFlowDeliveryFailures", "StayFlowClientErrorSpike"):
            with self.subTest(rule=title):
                rule = self.rule(title)
                self.assertEqual(rule["labels"], {"env": "production", "observer": "service", "product": "stayflow",
                                                  "severity": "warning", "target_server": "product"})
                self.assertEqual((rule["noDataState"], rule["execErrState"]), ("OK", "Alerting"))
                self.assertEqual(rule["folderUID"], "central-product")
                self.assertEqual(rule["ruleGroup"], "stayflow")
                self.assertTrue(rule["annotations"]["next_steps"] and rule["annotations"]["measurement"])

    def test_the_telegram_contact_point_reads_its_token_from_a_file_and_holds_no_secret(self):
        text = (self.grafana / "telegram-contact-point.yml").read_text()
        self.assertIn("bottoken: $__file{/run/secrets/telegram_ops_bot_token}", text)
        self.assertIsNone(re.search(r"\d{6,}:[A-Za-z0-9_-]{30,}", text), "a Telegram bot token must never be in git")

    def test_no_monitoring_file_carries_a_credential(self):
        for path in MONITORING.rglob("*"):
            if path.is_file() and path.suffix in {".json", ".yml", ".py", ".service", ".timer"}:
                text = path.read_text()
                self.assertIsNone(re.search(r"\b\d{8,}:[A-Za-z0-9_-]{35}\b", text), path)
                self.assertNotRegex(text, r"(?i)password\s*[:=]\s*(?![/.$<@])\S{6,}", path)     # a path or placeholder is no secret



class BackendRelayTests(unittest.TestCase):
    relay = load("backend_relay", "stayflow-backend-metrics-relay.py")

    def render_with(self, existing, answers):
        """render() with the Docker DNS and the upstream fetch replaced: `existing` colors resolve, `answers` maps color -> (status, body)."""
        relay = self.relay
        saved = (relay.exists, relay.fetch)
        relay.exists = lambda host: host.rsplit("-", 1)[1] in existing
        relay.fetch = lambda host: answers[host.rsplit("-", 1)[1]]
        try:
            return relay.render()
        finally:
            relay.exists, relay.fetch = saved

    def test_the_color_label_is_set_from_the_container_and_replaces_whatever_the_backend_sent(self):
        with_color = self.relay.with_color
        self.assertEqual(with_color("up 1", "blue"), 'up{color="blue"} 1')
        self.assertEqual(with_color('a{x="1"} 2 1700000000', "green"), 'a{x="1",color="green"} 2 1700000000')
        self.assertEqual(with_color('a{color="none",x="y"} 3', "blue"), 'a{x="y",color="blue"} 3')
        self.assertEqual(with_color('a{x="has } and \\" inside"} 4', "blue"), 'a{x="has } and \\" inside",color="blue"} 4')
        self.assertEqual(with_color('a_bucket{le="+Inf"} 5', "blue"), 'a_bucket{le="+Inf",color="blue"} 5')

    def test_a_line_that_is_not_a_sample_is_passed_through_untouched(self):
        for line in ("# EOF", "{x} 1", 'a{x="unterminated} 1', 'a{x=1} 1', "a{b=\"c\"}"):
            with self.subTest(line=line):
                self.assertEqual(self.relay.with_color(line, "blue"), line)

    def test_help_and_type_are_declared_once_when_both_colors_answer(self):
        body = b"# HELP up Up.\n# TYPE up gauge\nup 1\n"
        text = self.render_with(("blue", "green"), {"blue": (200, body), "green": (200, body)})
        self.assertEqual(text.count("# HELP up Up."), 1)
        self.assertEqual(text.count("# TYPE up gauge"), 1)
        self.assertIn('up{color="blue"} 1', text)
        self.assertIn('up{color="green"} 1', text)

    def test_a_color_without_a_container_produces_no_series_at_all(self):
        text = self.render_with(("blue",), {"blue": (200, b"up 1\n")})
        self.assertIn('stayflow_backend_scrape_up{color="blue"} 1', text)
        self.assertNotIn("green", text)

    def test_a_backend_without_the_endpoint_or_unreachable_is_down_and_contributes_no_samples(self):
        for answer in ((404, b"<html>not found</html>"), (503, b"x"), (None, b"")):
            with self.subTest(answer=answer[0]):
                text = self.render_with(("blue",), {"blue": answer})
                self.assertIn('stayflow_backend_scrape_up{color="blue"} 0', text)
                self.assertIn('stayflow_backend_scrape_bytes{color="blue"} 0', text)
                self.assertNotIn("not found", text)

    def test_nothing_is_cached_so_a_dead_backend_leaves_no_old_numbers(self):
        up = self.render_with(("blue",), {"blue": (200, b"jvm_x 7\n")})
        down = self.render_with(("blue",), {"blue": (None, b"")})
        self.assertIn('jvm_x{color="blue"} 7', up)
        self.assertNotIn("jvm_x", down)

    def test_fetch_reports_status_and_body_and_never_raises(self):
        import http.server, threading

        class Answer(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                status = 200 if self.path == "/actuator/prometheus" else 404
                self.send_response(status)
                self.end_headers()
                self.wfile.write(b"up 1\n")

            def log_message(self, *_):
                pass
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Answer)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        relay = self.relay
        saved = relay.MANAGEMENT_PORT
        try:
            relay.MANAGEMENT_PORT = server.server_address[1]
            self.assertEqual(relay.fetch("127.0.0.1"), (200, b"up 1\n"))
        finally:
            server.shutdown()
            server.server_close()
        relay.MANAGEMENT_PORT = server.server_address[1]                     # now closed: connection refused
        try:
            self.assertEqual(relay.fetch("127.0.0.1"), (None, b""))
        finally:
            relay.MANAGEMENT_PORT = saved

    def test_only_metrics_is_served_and_the_upstream_cannot_be_chosen_by_the_caller(self):
        import http.client, http.server, threading
        relay = self.relay
        saved = (relay.exists, relay.fetch)
        calls = []
        relay.exists = lambda host: host.endswith("blue")
        relay.fetch = lambda host: calls.append(host) or (200, b"up 1\n")
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), relay.Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            def get(path):
                connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1])
                connection.request("GET", path)
                response = connection.getresponse()
                return response.status, response.read().decode()
            status, body = get("/metrics")
            self.assertEqual(status, 200)
            self.assertIn('up{color="blue"} 1', body)
            self.assertEqual(get("/")[0], 404)
            self.assertEqual(get("/actuator/prometheus")[0], 404)
            self.assertEqual(get("/metrics/../etc/passwd")[0], 404)
            self.assertEqual(get("/metrics?target=evil.example")[0], 200)
            self.assertEqual(set(calls), {"stayflow-backend-blue"})                    # a query string never changes the upstream
        finally:
            server.shutdown()
            server.server_close()
            relay.exists, relay.fetch = saved


class BackendScrapeFilesTests(unittest.TestCase):
    prod = MONITORING / "prod"

    def test_the_relay_is_hardened_private_and_published_on_loopback_only(self):
        text = (self.prod / "compose-stayflow-backend-metrics-relay.yml").read_text()
        for needle in ("read_only: true", "cap_drop: [ALL]", "no-new-privileges:true", "mem_limit: 64m", "cpus: 0.25",
                       "127.0.0.1:18081:9188", "networks: [stayflow-prod-net]", "stayflow-backend-metrics-relay.py:/app/relay.py:ro"):
            self.assertIn(needle, text)
        self.assertNotRegex(text, r"(?m)^\s*-\s*['\"]?(0\.0\.0\.0:)?\d+:\d+")              # no port is published on all interfaces

    def test_the_postgres_exporter_is_pinned_hardened_and_gets_its_password_from_a_file(self):
        text = (self.prod / "compose-stayflow-postgres-exporter.yml").read_text()
        self.assertRegex(text, r"image: prometheuscommunity/postgres-exporter:v\d+\.\d+\.\d+\n")   # a pinned release, never latest
        for needle in ("read_only: true", "cap_drop: [ALL]", "no-new-privileges:true", "127.0.0.1:18187:9187",
                       "DATA_SOURCE_USER: stayflow_monitor", "DATA_SOURCE_PASS_FILE: /run/secrets/pg_monitor_password",
                       "./secrets/pg-monitor-password:/run/secrets/pg_monitor_password:ro", "--extend.query-path=/queries.yaml"):
            self.assertIn(needle, text)
        self.assertNotIn("DATA_SOURCE_PASS:", text)                                       # the password is never an env value
        self.assertNotIn("DATA_SOURCE_NAME", text)                                        # a DSN would carry it

    def test_the_statement_query_is_kept_out_of_the_default_query_file_until_the_extension_exists(self):
        default = (self.prod / "postgres-exporter/queries.yaml").read_text()
        statements = (self.prod / "postgres-exporter/queries-statements.yaml").read_text()
        self.assertIn("stayflow_pg_table:", default)
        self.assertNotIn("stayflow_pg_statement", default)
        self.assertNotIn("pg_stat_statements", default)
        self.assertIn("stayflow_pg_statement:", statements)
        self.assertIn("FROM pg_stat_statements", statements)
        self.assertIn("LIMIT 25", statements)
        for text in (default, statements):
            self.assertNotRegex(text, r"(?i)\b(insert|update|delete|drop|alter|create|truncate)\s")   # read-only SQL

    def test_the_srv_tunnel_forwards_exactly_the_relay_and_the_exporter_and_is_a_separate_unit(self):
        text = (MONITORING / "srv/observe-central-to-stayflow.service").read_text()
        self.assertEqual(re.findall(r"-L (\S+)", text), ["127.0.0.1:19190:127.0.0.1:18081", "127.0.0.1:19191:127.0.0.1:18187"])
        for needle in ("ExitOnForwardFailure=yes", "StrictHostKeyChecking=yes", "BatchMode=yes", "Restart=always", "root@@PROD_SSH_HOST@"):
            self.assertIn(needle, text)
        self.assertIsNone(re.search(r"\b100\.\d{1,3}\.\d{1,3}\.\d{1,3}\b", text))        # the prod address is a placeholder

    def test_the_prometheus_jobs_scrape_the_forwarded_ports_and_label_like_the_other_product_jobs(self):
        jobs = {job["job_name"]: job for job in json.loads((MONITORING / "central/prometheus-stayflow-backend-jobs.json").read_text())}
        self.assertEqual(set(jobs), {"stayflow-backend", "stayflow-postgres"})
        self.assertEqual(jobs["stayflow-backend"]["static_configs"][0]["targets"], ["127.0.0.1:19190"])
        self.assertEqual(jobs["stayflow-backend"]["metrics_path"], "/metrics")                # the relay serves /metrics, not the actuator path
        self.assertEqual(jobs["stayflow-postgres"]["static_configs"][0]["targets"], ["127.0.0.1:19191"])
        for job in jobs.values():
            self.assertEqual(job["static_configs"][0]["labels"],
                             {"env": "production", "product": "stayflow", "observer": "service", "target_server": "product"})
            self.assertLess(int(job["scrape_timeout"].rstrip("s")), int(job["scrape_interval"].rstrip("s")))

    def test_the_readme_has_the_idempotent_cutover_runbook_and_keeps_the_password_out_of_commands(self):
        readme = (PRODUCTION / "README.md").read_text()
        section = readme[readme.index("## Giám sát (Grafana)"):readme.index("## CD: Prod seal và main")]
        for needle in ("stayflow-backend-metrics-relay.py", "stayflow-postgres-exporter", "observe-central-to-stayflow.service",
                       "permitopen", "shared_preload_libraries", "ALTER SYSTEM SET", "pg_stat_statements",
                       "CREATE EXTENSION IF NOT EXISTS pg_stat_statements", "queries-statements.yaml", "grep -q stayflow_pg_statement",
                       "docker compose restart stayflow-postgres-exporter", "secrets/pg-monitor-password", "monitoring-tunnel.service",
                       "GRANT pg_monitor TO stayflow_monitor"):
            self.assertIn(needle, section)
        self.assertNotIn("Đợt 2 (0.1.14)", section)
        self.assertIsNone(re.search(r"PASSWORD '[^%]", section))                          # the only password literal is the printf slot


if __name__ == "__main__":
    unittest.main()
