#!/usr/bin/env python3
"""Sleep and wake sidecar of one development instance; standard library only.

After WAKER_IDLE_MINUTES without traffic it stops the heavy containers (SERVICES; postgres, mailpit and nginx keep running).
nginx sends every request it could not proxy (502) here; the request is held until the stopped containers are healthy,
then answered with a 307 to the same URI. It talks to the Docker Engine API over its socket and only ever touches
containers that carry every WAKER_SCOPE_LABELS label (this instance) and whose Compose service is in SERVICES.
"""
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
import socket
import sys
import threading
import time
from datetime import datetime
from urllib.parse import quote
from urllib.request import urlopen

SERVICES = ('livekit', 'backend', 'pwa', 'console')  # start order; stopping runs in reverse
WAITS_FOR = {'backend': ('livekit',)}  # depends_on between SERVICES in docker-compose.yml: start only once healthy
SERVICE_LABEL = 'com.docker.compose.service'
WAKE_SECONDS = 150  # a held request is given up after this; nginx waits 160
SEQUENCE_SECONDS = 140  # the start sequence ends first, so every waiter still gets its answer
# nginx.conf resolver valid=5s: a name that did not resolve is remembered that long, so a redirect sent sooner than that
# after the last held request could meet the same 502 again.
SETTLE_SECONDS = 6
JOIN_GRACE = 3  # a 502 seen just before a wake ended can reach this waker just after it
POLL_SECONDS = 1
TICK_SECONDS = 30
STOP_SECONDS = 30
LOG_LIMIT = 1 << 20  # nginx appends to the activity log; it is emptied beyond this
UP = 'up'  # nothing needed starting: the 502 did not come from sleep, so a redirect would loop


def log(message):
    print(f'[waker] {message}', flush=True)


class DockerError(RuntimeError):
    pass


class UnixConnection(HTTPConnection):
    def __init__(self, path, timeout):
        super().__init__('localhost', timeout=timeout)
        self.path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self.path)


class Docker:
    def __init__(self, path='/var/run/docker.sock'):
        self.path = path

    def request(self, method, url, timeout=30):
        connection = UnixConnection(self.path, timeout)
        try:
            connection.request(method, url)
            response = connection.getresponse()
            body = response.read()
        finally:
            connection.close()
        if response.status >= 400:
            raise DockerError(f'{method} {url.split("?")[0]} -> {response.status}')
        return json.loads(body) if body else None

    def containers(self, labels):
        filters = quote(json.dumps({'label': [f'{key}={value}' for key, value in labels.items()]}))
        return self.request('GET', f'/containers/json?all=1&filters={filters}')

    def inspect(self, ident):
        return self.request('GET', f'/containers/{ident}/json')

    def start(self, ident):
        self.request('POST', f'/containers/{ident}/start')

    def stop(self, ident, seconds):
        self.request('POST', f'/containers/{ident}/stop?t={seconds}', timeout=seconds + 15)


def open_streams(url):
    """Connections nginx is reading from or writing to, minus this request. Idle keep-alive ones (Waiting) do not count,
    but an SSE or WebSocket stream is one that only reaches the access log when it ends."""
    with urlopen(url, timeout=3) as response:
        match = re.search(r'Reading: (\d+) Writing: (\d+)', response.read().decode())
    return max(int(match[1]) + int(match[2]) - 1, 0)


def started_at(text):
    """Docker's RFC 3339 StartedAt (nanosecond fraction, Z) as epoch seconds; 0 for a container that never started."""
    match = re.fullmatch(r'(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?Z', text)
    if not match or text.startswith('0001'):
        return 0.0
    return datetime.fromisoformat(f'{match[1]}.{(match[2] or "0")[:6].ljust(6, "0")}+00:00').timestamp()


class Operation:
    def __init__(self):
        self.finished = False
        self.result = None


class Waker:
    def __init__(self, docker, scope, idle_seconds, streams, activity_file, clock=time.time, sleep=time.sleep):
        if not scope:
            raise ValueError('An empty scope would reach every container on this host.')
        self.docker, self.scope, self.idle_seconds = docker, scope, idle_seconds
        self.streams, self.activity_file = streams, activity_file
        self.clock, self.sleep = clock, sleep
        self.busy = threading.Lock()  # one start or stop sequence at a time
        self.cv = threading.Condition()
        self.operation = None
        self.last_join = 0.0
        self.finished = (0.0, None)  # when and how the last wake ended
        self.last_stream = self.last_log = self.clock()  # the idle clock starts now

    def states(self):
        """Service -> state of its newest container; an older twin is a Compose recreate in progress."""
        newest = {}
        for item in self.docker.containers(self.scope):
            service = item.get('Labels', {}).get(SERVICE_LABEL)
            if service in SERVICES and item['Created'] >= newest.get(service, {'Created': -1})['Created']:
                newest[service] = item
        result = {}
        for service, item in newest.items():
            try:
                state = self.docker.inspect(item['Id'])['State']
            except DockerError:
                continue  # removed in the meantime
            started = state.get('StartedAt', '')
            result[service] = {'id': item['Id'], 'status': state['Status'], 'health': state.get('Health', {}).get('Status'),
                               'started': started_at(started)}
        return result

    @staticmethod
    def ready(state):
        return state['status'] == 'running' and state['health'] in (None, 'healthy')

    def converge(self, deadline):
        """Start what is stopped, in SERVICES order, until everything is healthy; False at the deadline."""
        while True:
            states = self.states()
            if all(self.ready(state) for state in states.values()):
                return bool(states)
            for service in SERVICES:
                state = states.get(service)
                if state and state['status'] == 'exited':
                    if not all(self.ready(states[dep]) for dep in WAITS_FOR.get(service, ()) if dep in states):
                        break
                    log(f'start {service}')
                    self.docker.start(state['id'])
            if self.clock() >= deadline:
                return False
            self.sleep(POLL_SECONDS)

    def lead(self, arrival):
        if not self.busy.acquire(timeout=SEQUENCE_SECONDS):
            return 'failed'
        try:
            states = self.states()
            if not states:
                return 'failed'
            if all(self.ready(state) for state in states.values()):
                when, result = self.finished
                return 'ready' if result == 'ready' and arrival - when < JOIN_GRACE else UP
            began = self.clock()
            ok = self.converge(arrival + SEQUENCE_SECONDS)
            log(f'wake {"complete" if ok else "failed"} after {self.clock() - began:.0f}s')
            return 'ready' if ok else 'failed'
        finally:
            self.busy.release()

    def wake(self):
        """Blocks until the instance is healthy: 'ready', or UP when it was not asleep, or 'failed' at the time limit."""
        arrival = self.clock()
        deadline = arrival + WAKE_SECONDS
        with self.cv:
            self.last_join = arrival
            operation = self.operation
            leader = operation is None
            if leader:
                operation = self.operation = Operation()
        if leader:
            try:
                operation.result = self.lead(arrival)
            except Exception as error:  # Docker unreachable or unexpected; the waiters still get an answer
                log(f'wake error: {error}')
                operation.result = 'failed'
            with self.cv:
                self.operation = None
                self.finished = (self.clock(), operation.result)
                operation.finished = True
                self.cv.notify_all()
        else:
            with self.cv:
                self.cv.wait_for(lambda: operation.finished, timeout=deadline - self.clock())
            if not operation.finished:
                return 'failed'
        if operation.result == 'ready':
            self.settle(deadline)
        return operation.result

    def settle(self, deadline):
        while True:
            with self.cv:
                until = min(self.last_join + SETTLE_SECONDS, deadline)
            if until <= self.clock():
                return
            self.sleep(min(until - self.clock(), 0.5))

    def log_activity(self):
        """Newest request time in nginx's activity log ($msec per line); truncation loses nothing already read."""
        try:
            with open(self.activity_file, 'rb') as stream:
                size = stream.seek(0, os.SEEK_END)
                stream.seek(max(size - 256, 0))
                text = stream.read().decode(errors='replace')
            if size > LOG_LIMIT:
                os.truncate(self.activity_file, 0)
        except OSError:
            return self.last_log
        lines = text.split('\n')[:-1]  # the last element is a line nginx is still writing, or empty
        for line in reversed(lines):
            try:
                self.last_log = max(self.last_log, float(line))
                break
            except ValueError:
                continue
        return self.last_log

    def tick(self):
        """Stops the heavy containers once nothing has used the instance for the idle time."""
        if not self.idle_seconds or not self.busy.acquire(blocking=False):
            return
        try:
            running = {service: state for service, state in self.states().items() if state['status'] == 'running'}
            if not running:
                return
            now = self.clock()
            try:
                if self.streams():
                    self.last_stream = now
            except (OSError, ValueError, TypeError):
                self.last_stream = now  # cannot see nginx: not provably idle
            activity = max(self.last_stream, self.log_activity(), *(state['started'] for state in running.values()))
            if now - activity < self.idle_seconds:
                return
            log(f'idle for {(now - activity) / 60:.0f} min: stop {", ".join(running)}')
            for service in reversed(SERVICES):
                if service in running:
                    try:
                        self.docker.stop(running[service]['id'], STOP_SECONDS)
                    except DockerError as error:
                        log(f'stop {service} failed: {error}')
        finally:
            self.busy.release()


def handler(waker):
    class Handler(BaseHTTPRequestHandler):
        def reply(self, status, body='', **headers):
            data = body.encode()
            self.send_response(status)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            for key, value in headers.items():
                self.send_header(key.replace('_', '-'), value)
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(data)

        def serve(self):
            if self.path == '/healthz':
                return self.reply(200, 'ok\n')
            if self.path != '/wake':
                return self.reply(404, 'not found\n')
            result = waker.wake()
            if result == 'ready':
                # One leading slash only: "//host" would be a redirect to another site.
                return self.reply(307, Location='/' + self.headers.get('X-Original-URI', '').lstrip('/'))
            if result == UP:
                return self.reply(503, 'The instance is awake but the gateway could not reach it. Retry in a few seconds.\n',
                                  Retry_After='5')
            return self.reply(503, f'The instance did not become healthy within {SEQUENCE_SECONDS}s. '
                                   'Check compose.sh logs backend for this instance.\n', Retry_After='30')

        do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = serve

        def log_message(self, *args):
            pass
    return Handler


def idle_loop(waker, sleep=time.sleep):
    while True:
        try:
            waker.tick()
        except Exception as error:  # Docker unreachable: try again next time, never take the instance down
            log(f'idle check failed: {error}')
        sleep(TICK_SECONDS)


def main():
    scope = dict(item.split('=', 1) for item in os.environ.get('WAKER_SCOPE_LABELS', '').split(',') if '=' in item)
    waker = Waker(Docker(), scope, int(os.environ['WAKER_IDLE_MINUTES']) * 60,
                  lambda: open_streams(os.environ['WAKER_STATUS_URL']), os.environ['WAKER_ACTIVITY_FILE'])
    server = ThreadingHTTPServer(('0.0.0.0', 8090), handler(waker))
    server.daemon_threads = True

    threading.Thread(target=idle_loop, args=(waker,), daemon=True).start()
    log(f'watching {len(scope)} labels; idle limit {os.environ["WAKER_IDLE_MINUTES"]} min')
    server.serve_forever()


if __name__ == '__main__':
    sys.exit(main())
