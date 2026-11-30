"""The waker's sleep and wake decisions against a fake Docker Engine: no real Docker, no real time."""
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
import io
import os
import re
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import yaml

DEV = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEV))
import waker
from waker import DockerError, Waker

SCOPE = {'io.stayflow.dev.managed': '1', 'io.stayflow.dev.uid': '1000', 'io.stayflow.dev.project': 'mine'}
HEALTHY_AFTER = {'livekit': 10, 'backend': 50, 'pwa': 10, 'console': 10}


class Clock:
    """Time advances only when something sleeps; threads share it."""

    def __init__(self):
        self.now = 1_000_000.0
        self.lock = threading.Lock()

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        with self.lock:
            self.now += seconds


class FakeDocker:
    def __init__(self, clock, stopped=True):
        self.clock, self.started, self.stopped_ids, self.calls = clock, [], [], []
        self.items = {}
        for number, service in enumerate(['postgres', 'mailpit', 'nginx', 'waker', *waker.SERVICES]):
            self.add(service, SCOPE, status='exited' if stopped and service in waker.SERVICES else 'running', created=number)
        # Another instance, and another user's containers, with the same services.
        for service in waker.SERVICES:
            self.add(service, {**SCOPE, 'io.stayflow.dev.project': 'other'}, status='exited', created=50)
            self.add(service, {'io.stayflow.dev.managed': '1'}, status='exited', created=51)

    def add(self, service, labels, status='running', created=0, ident=None, health_at=None):
        ident = ident or f'{service}-{len(self.items)}'
        self.items[ident] = {'Id': ident, 'Created': created, 'Labels': {**labels, waker.SERVICE_LABEL: service},
                             'status': status, 'since': self.clock() - 10_000 if status == 'running' else 0,
                             'healthy_at': health_at if health_at is not None else self.clock() - 10_000}
        return ident

    def of(self, service, project='mine'):
        return next(i for i in self.items.values() if i['Labels'][waker.SERVICE_LABEL] == service
                    and i['Labels'].get('io.stayflow.dev.project') == project and i['Created'] < 50)

    def containers(self, labels):
        self.calls.append(('list', dict(labels)))
        return [{'Id': i['Id'], 'Created': i['Created'], 'Labels': i['Labels']} for i in self.items.values()
                if all(i['Labels'].get(k) == v for k, v in labels.items())]

    def inspect(self, ident):
        if ident not in self.items:
            raise DockerError('404')
        item = self.items[ident]
        state = {'Status': item['status'], 'StartedAt': '0001-01-01T00:00:00Z'}
        if item['status'] == 'running':
            state['StartedAt'] = datetime.fromtimestamp(item['since'], timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f') + '123Z'
            state['Health'] = {'Status': 'healthy' if self.clock() >= item['healthy_at'] else 'starting'}
        return {'State': state}

    def start(self, ident):
        item = self.items[ident]
        service = item['Labels'][waker.SERVICE_LABEL]
        self.calls.append(('start', service, item['Labels'].get('io.stayflow.dev.project'), self.clock()))
        item.update(status='running', since=self.clock(), healthy_at=self.clock() + HEALTHY_AFTER[service])

    def stop(self, ident, seconds):
        item = self.items[ident]
        self.calls.append(('stop', item['Labels'][waker.SERVICE_LABEL], item['Labels'].get('io.stayflow.dev.project')))
        item['status'] = 'exited'

    def touched(self, kind):
        return [call for call in self.calls if call[0] == kind]


class WakerCase(unittest.TestCase):
    def setUp(self):
        quiet = patch('waker.log')
        quiet.start()
        self.addCleanup(quiet.stop)
        self.clock = Clock()
        self.docker = FakeDocker(self.clock)
        self.dir = tempfile.TemporaryDirectory()
        self.log = os.path.join(self.dir.name, 'activity.log')
        self.streams = 0
        self.addCleanup(self.dir.cleanup)

    def make(self, idle=1800, **kwargs):
        return Waker(self.docker, SCOPE, idle, lambda: self.streams, self.log, clock=self.clock, sleep=self.clock.sleep, **kwargs)

    def write_activity(self, *times):
        with open(self.log, 'w') as stream:
            stream.write(''.join(f'{t:.3f}\n' for t in times))


class ScopeTests(WakerCase):
    def test_an_empty_scope_is_refused(self):
        with self.assertRaises(ValueError):
            Waker(self.docker, {}, 60, lambda: 0, self.log)

    def test_only_this_instance_and_only_the_four_services_are_touched(self):
        waker_ = self.make()
        waker_.wake()
        self.assertTrue(self.docker.touched('start'))
        self.assertEqual({call[1] for call in self.docker.touched('start')}, set(waker.SERVICES))
        self.assertEqual({call[2] for call in self.docker.touched('start')}, {'mine'})
        self.clock.sleep(10_000)
        waker_.tick()
        stops = self.docker.touched('stop')
        self.assertEqual({call[1] for call in stops}, set(waker.SERVICES))
        self.assertEqual({call[2] for call in stops}, {'mine'})
        for service in ['postgres', 'mailpit', 'nginx', 'waker']:
            self.assertEqual(self.docker.of(service)['status'], 'running')

    def test_every_listing_carries_every_scope_label(self):
        self.make().wake()
        self.assertTrue(all(call[1] == SCOPE for call in self.docker.touched('list')))

    def test_the_engine_request_filters_by_every_label(self):
        with patch.object(waker.Docker, 'request', return_value=[]) as request:
            waker.Docker().containers(SCOPE)
        url = request.call_args.args[1]
        self.assertTrue(url.startswith('/containers/json?all=1&filters='))
        for pair in ['io.stayflow.dev.managed%3D1', 'io.stayflow.dev.uid%3D1000', 'io.stayflow.dev.project%3Dmine']:
            self.assertIn(pair, url)


class IdleTests(WakerCase):
    def setUp(self):
        super().setUp()
        self.docker = FakeDocker(self.clock, stopped=False)

    def stops(self):
        return [call[1] for call in self.docker.touched('stop')]

    def test_recent_file_activity_keeps_it_awake_old_activity_lets_it_sleep(self):
        waker_ = self.make(idle=600)
        self.clock.sleep(1000)
        self.write_activity(self.clock() - 100)
        waker_.tick()
        self.assertEqual(self.stops(), [])
        self.clock.sleep(550)
        waker_.tick()
        self.assertEqual(self.stops(), ['console', 'pwa', 'backend', 'livekit'])

    def test_the_idle_clock_starts_with_the_waker(self):
        waker_ = self.make(idle=600)
        self.clock.sleep(300)
        waker_.tick()
        self.assertEqual(self.stops(), [])
        self.clock.sleep(301)
        waker_.tick()
        self.assertEqual(len(self.stops()), 4)

    def test_an_open_stream_counts_as_activity_every_time_it_is_seen(self):
        waker_ = self.make(idle=600)
        self.clock.sleep(10_000)
        self.streams = 1
        waker_.tick()
        self.clock.sleep(550)
        self.streams = 0
        waker_.tick()
        self.assertEqual(self.stops(), [])
        self.clock.sleep(100)
        waker_.tick()
        self.assertEqual(len(self.stops()), 4)

    def test_an_unreadable_nginx_is_not_proven_idle(self):
        def broken():
            raise OSError('nginx down')
        waker_ = Waker(self.docker, SCOPE, 600, broken, self.log, clock=self.clock, sleep=self.clock.sleep)
        self.clock.sleep(10_000)
        waker_.tick()
        self.assertEqual(self.stops(), [])

    def test_zero_never_sleeps(self):
        waker_ = self.make(idle=0)
        self.clock.sleep(10 ** 7)
        waker_.tick()
        self.assertEqual(self.stops(), [])

    def test_a_container_that_just_started_restarts_the_idle_clock(self):
        waker_ = self.make(idle=600)
        self.clock.sleep(10_000)
        self.docker.of('backend')['since'] = self.clock() - 60
        waker_.tick()
        self.assertEqual(self.stops(), [])
        self.clock.sleep(541)
        waker_.tick()
        self.assertEqual(len(self.stops()), 4)

    def test_nothing_running_means_nothing_to_stop(self):
        self.docker = FakeDocker(self.clock, stopped=True)
        waker_ = self.make(idle=60)
        self.clock.sleep(10_000)
        waker_.tick()
        self.assertEqual(self.docker.touched('stop'), [])

    def test_the_log_is_trimmed_without_forgetting_its_newest_request(self):
        waker_ = self.make(idle=600)
        self.clock.sleep(10_000)
        with open(self.log, 'w') as stream:
            stream.write('1.000\n' * (waker.LOG_LIMIT // 6 + 10))
            stream.write(f'{self.clock() - 100:.3f}\n')
        waker_.tick()
        self.assertEqual(os.path.getsize(self.log), 0)
        self.assertEqual(self.stops(), [])
        waker_.tick()  # the empty file must not read as "no activity"
        self.assertEqual(self.stops(), [])

    def test_a_partial_last_line_is_skipped(self):
        waker_ = self.make(idle=600)
        self.clock.sleep(10_000)
        with open(self.log, 'w') as stream:
            stream.write(f'{self.clock() - 10:.3f}\n17')
        waker_.tick()
        self.assertEqual(self.stops(), [])

    def test_a_failed_stop_does_not_leave_the_others_running(self):
        waker_ = self.make(idle=60)
        self.clock.sleep(10_000)
        real = self.docker.stop

        def stop(ident, seconds):
            if self.docker.items[ident]['Labels'][waker.SERVICE_LABEL] == 'pwa':
                raise DockerError('boom')
            real(ident, seconds)
        with patch.object(self.docker, 'stop', side_effect=stop):
            waker_.tick()
        self.assertEqual(self.stops(), ['console', 'backend', 'livekit'])

    def test_the_idle_loop_survives_docker_errors(self):
        waker_ = self.make(idle=60)
        rounds = []

        def sleep(seconds):
            rounds.append(seconds)
            if len(rounds) == 3:
                raise StopIteration
        with patch.object(waker_, 'tick', side_effect=DockerError('socket gone')):
            with self.assertRaises(StopIteration):
                waker.idle_loop(waker_, sleep)
        self.assertEqual(len(rounds), 3)


class WakeTests(WakerCase):
    def test_start_order_waits_for_livekit_before_backend(self):
        result = self.make().wake()
        self.assertEqual(result, 'ready')
        starts = self.docker.touched('start')
        self.assertEqual([call[1] for call in starts if call[2] == 'mine'], ['livekit', 'backend', 'pwa', 'console'])
        by_service = {call[1]: call[3] for call in starts}
        self.assertGreaterEqual(by_service['backend'] - by_service['livekit'], HEALTHY_AFTER['livekit'])
        self.assertGreaterEqual(by_service['pwa'], by_service['backend'])
        self.assertTrue(all(self.docker.of(s)['status'] == 'running' for s in waker.SERVICES))

    def test_nothing_asleep_and_all_healthy_answers_without_a_redirect(self):
        self.docker = FakeDocker(self.clock, stopped=False)
        self.assertEqual(self.make().wake(), waker.UP)
        self.assertEqual(self.docker.touched('start'), [])

    def test_a_container_that_is_merely_starting_is_waited_for_not_started(self):
        self.docker = FakeDocker(self.clock, stopped=False)
        self.docker.of('backend')['healthy_at'] = self.clock() + 30
        started = self.clock()
        self.assertEqual(self.make().wake(), 'ready')
        self.assertEqual(self.docker.touched('start'), [])
        self.assertGreaterEqual(self.clock() - started, 30)

    def test_a_replaced_container_is_ignored_in_favour_of_its_successor(self):
        self.docker = FakeDocker(self.clock, stopped=False)
        old = self.docker.of('backend')
        old.update(status='exited')
        new = self.docker.add('backend', SCOPE, status='created', created=20, ident='backend-new')
        self.docker.items[new].update(healthy_at=self.clock() + 20)

        def compose_starts_it():
            self.docker.items[new]['status'] = 'running'
        timer = threading.Timer(0.05, compose_starts_it)
        timer.start()
        real_sleep = self.clock.sleep

        def sleep(seconds):
            real_sleep(seconds)
            threading.Event().wait(0.01)
        waker_ = Waker(self.docker, SCOPE, 1800, lambda: 0, self.log, clock=self.clock, sleep=sleep)
        self.assertEqual(waker_.wake(), 'ready')
        timer.join()
        self.assertEqual(self.docker.touched('start'), [])
        self.assertEqual(old['status'], 'exited')

    def test_a_backend_that_never_gets_healthy_fails_in_bounded_time(self):
        self.docker.add('backend', SCOPE, status='running', created=9, ident='stuck', health_at=self.clock() + 10 ** 9)
        for item in self.docker.items.values():
            if item['Labels'].get(waker.SERVICE_LABEL) == 'backend' and item['Created'] < 9:
                item['status'] = 'running'
                item['healthy_at'] = self.clock() + 10 ** 9
        waker_ = self.make()
        began = self.clock()
        self.assertEqual(waker_.wake(), 'failed')
        self.assertLessEqual(self.clock() - began, waker.SEQUENCE_SECONDS + 2 * waker.POLL_SECONDS)
        self.assertGreaterEqual(self.clock() - began, waker.SEQUENCE_SECONDS)

    def test_no_container_at_all_fails_at_once(self):
        self.docker.items.clear()
        began = self.clock()
        self.assertEqual(self.make().wake(), 'failed')
        self.assertEqual(self.clock(), began)

    def test_docker_being_unreachable_fails_the_request_not_the_waker(self):
        with patch.object(self.docker, 'containers', side_effect=DockerError('socket')):
            waker_ = self.make()
            self.assertEqual(waker_.wake(), 'failed')
        self.assertEqual(self.make().wake(), 'ready')

    def test_concurrent_requests_share_one_start_sequence(self):
        waker_ = self.make()
        results = []
        entered = threading.Event()
        real_sleep = self.clock.sleep

        def slow_sleep(seconds):
            entered.set()
            threading.Event().wait(0.002)  # let the other requests join while the leader is mid-sequence
            real_sleep(seconds)
        waker_.sleep = slow_sleep
        threads = [threading.Thread(target=lambda: results.append(waker_.wake())) for _ in range(4)]
        threads[0].start()
        entered.wait(5)
        for thread in threads[1:]:
            thread.start()
        for thread in threads:
            thread.join(30)
        self.assertEqual(results, ['ready'] * 4)
        self.assertEqual(sorted(call[1] for call in self.docker.touched('start')), sorted(waker.SERVICES))

    def test_a_redirect_waits_out_the_resolver_cache_of_the_last_request(self):
        waker_ = self.make()
        waker_.wake()  # the wake itself outlasts the window, so only a later arrival has to wait
        late = self.clock()
        self.assertEqual(waker_.wake(), 'ready')  # everything is healthy and the wake has just ended
        resolver_cache = int(re.search(r'resolver \S+ valid=(\d+)s', (DEV / 'nginx.conf').read_text())[1])
        self.assertGreater(waker.SETTLE_SECONDS, resolver_cache)
        self.assertGreaterEqual(self.clock() - late, resolver_cache)

    def test_a_request_long_after_a_wake_is_not_redirected_again(self):
        waker_ = self.make()
        waker_.wake()
        self.clock.sleep(waker.JOIN_GRACE + 1)
        self.assertEqual(waker_.wake(), waker.UP)


class HandlerTests(unittest.TestCase):
    def serve(self, result):
        class Stub:
            def wake(self):
                return result
        server = ThreadingHTTPServer(('127.0.0.1', 0), waker.handler(Stub()))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server.server_address[1]

    def call(self, port, method, path, headers=None):
        connection = HTTPConnection('127.0.0.1', port, timeout=5)
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read().decode()

    def test_a_woken_instance_redirects_to_the_same_uri(self):
        port = self.serve('ready')
        for method in ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']:
            status, headers, _ = self.call(port, method, '/wake', {'X-Original-URI': '/api/x/y?a=1&b=%20'})
            self.assertEqual((status, headers['Location']), (307, '/api/x/y?a=1&b=%20'), method)
        self.assertEqual(self.call(port, 'HEAD', '/wake', {'X-Original-URI': '/h'})[0], 307)

    def test_the_redirect_never_leaves_the_site(self):
        port = self.serve('ready')
        self.assertEqual(self.call(port, 'GET', '/wake', {'X-Original-URI': '//evil.example/x'})[1]['Location'], '/evil.example/x')
        self.assertEqual(self.call(port, 'GET', '/wake', {})[1]['Location'], '/')

    def test_an_instance_that_was_not_asleep_answers_503_without_a_redirect(self):
        status, headers, body = self.call(self.serve(waker.UP), 'GET', '/wake', {'X-Original-URI': '/x'})
        self.assertEqual(status, 503)
        self.assertNotIn('Location', headers)
        self.assertIn('Retry', body)

    def test_a_failed_wake_points_to_the_backend_log(self):
        status, headers, body = self.call(self.serve('failed'), 'GET', '/wake', {'X-Original-URI': '/x'})
        self.assertEqual(status, 503)
        self.assertIn('compose.sh logs backend', body)
        self.assertTrue(headers['Content-Type'].startswith('text/plain'))

    def test_health_and_unknown_paths(self):
        port = self.serve('ready')
        self.assertEqual(self.call(port, 'GET', '/healthz')[0], 200)
        self.assertEqual(self.call(port, 'GET', '/other')[0], 404)


class StreamTests(unittest.TestCase):
    def count(self, text):
        with patch('waker.urlopen', return_value=io.BytesIO(text.encode())):
            return waker.open_streams('http://nginx:8082/nginx_status')

    def test_only_reading_and_writing_connections_count_and_not_the_poll_itself(self):
        base = 'Active connections: 3 \nserver accepts handled requests\n 10 10 20 \n'
        self.assertEqual(self.count(base + 'Reading: 0 Writing: 1 Waiting: 2 \n'), 0)
        self.assertEqual(self.count(base + 'Reading: 1 Writing: 3 Waiting: 0 \n'), 3)


class ComposeWiringTests(unittest.TestCase):
    def setUp(self):
        self.compose = yaml.safe_load((DEV / 'docker-compose.yml').read_text())
        self.services = self.compose['services']

    def test_the_allowlist_and_start_dependencies_mirror_the_template(self):
        self.assertTrue(set(waker.SERVICES) <= set(self.services))
        for service, needs in waker.WAITS_FOR.items():
            for need in needs:
                self.assertEqual(self.services[service]['depends_on'][need]['condition'], 'service_healthy')
        for service in ['postgres', 'mailpit', 'nginx', 'waker', 'seed']:
            self.assertNotIn(service, waker.SERVICES)

    def test_the_waker_sidecar(self):
        sidecar = self.services['waker']
        self.assertEqual(sidecar['image'], 'python:3.12-alpine')
        self.assertEqual(sidecar['restart'], 'unless-stopped')
        self.assertEqual(sidecar['mem_limit'], '64m')
        self.assertIn('healthcheck', sidecar)
        mounts = {m['target']: m for m in sidecar['volumes'] if isinstance(m, dict)}
        self.assertTrue(mounts['/waker/waker.py']['read_only'])
        self.assertTrue((DEV / mounts['/waker/waker.py']['source']).is_file())
        self.assertIn('/var/run/docker.sock', mounts)
        self.assertIn('activity-log:/activity', sidecar['volumes'])
        self.assertIn('activity-log:/var/log/stayflow', self.services['nginx']['volumes'])
        self.assertEqual(self.services['nginx']['depends_on']['waker']['condition'], 'service_started')

    def test_the_backend_localhost_port_enters_through_nginx(self):
        self.assertNotIn('ports', self.services['backend'])
        self.assertIn('127.0.0.1:${BACKEND_HTTP_PORT:-10119}:8080', self.services['nginx']['ports'])

    def test_every_proxied_server_wakes_and_resolves_at_request_time(self):
        conf = (DEV / 'nginx.conf').read_text()
        self.assertIn('resolver 127.0.0.11 valid=5s', conf)
        directives = [l.split('#')[0] for l in (conf + (DEV / 'nginx-wake.conf').read_text()).splitlines()]
        self.assertFalse([l for l in directives if 'proxy_intercept_errors' in l])
        servers = conf.split('\nserver {')[1:]
        proxied = [s for s in servers if 'proxy_pass' in s]
        self.assertEqual(len(proxied), 5)
        for server in proxied:
            self.assertIn('include /etc/nginx/snippets/wake.conf;', server)
        for line in conf.splitlines():
            if line.strip().startswith('proxy_pass'):
                self.assertRegex(line, r'proxy_pass \$[a-z]+;', 'a literal upstream is resolved once, at start')
        for line in ['access_log off;']:
            for marker in ['listen 127.0.0.1:8081;', 'listen 8082;']:
                self.assertIn(line, next(s for s in servers if marker in s))


if __name__ == '__main__':
    unittest.main()
