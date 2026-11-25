#!/usr/bin/env python3
"""Lease the persistent CI-only GPU device; EOF clears the app, never removes Android."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import select
import shlex
import signal
import subprocess
import sys
import time
import tempfile

IMAGE = 'redroid/redroid@sha256:a3e654caad74faed03cd5ead057a989e06f507778cda678e5d3b9772e0092f1c'
ROOT = Path.home() / '.local/share/stayflow-ci-worker'
DEVICE_NAME = 'stayflow-ci-android-persistent'
DEVICE_LABEL = 'io.stayflow.ci.android'
APP_ID = 'com.diid.stayflow'


def persistent_device(run, gpu):
    try:
        info = json.loads(run(['docker', 'inspect', DEVICE_NAME], capture=True))[0]
        reused = True
    except subprocess.CalledProcessError:
        run(['docker', 'run', '-d', '--name', DEVICE_NAME, '--restart', 'unless-stopped',
             '--label', f'{DEVICE_LABEL}=persistent-v1',
             '--label', 'io.stayflow.lifecycle=keep-running-do-not-cleanup',
             '--label', 'io.stayflow.purpose=exclusive-native-ci-not-development',
             '--privileged', '-p', '127.0.0.1::5555', IMAGE,
             'androidboot.redroid_width=720', 'androidboot.redroid_height=1280',
             'androidboot.redroid_dpi=240', 'androidboot.redroid_fps=30',
             'androidboot.redroid_gpu_mode=host', f'androidboot.redroid_gpu_node={gpu}'])
        info = json.loads(run(['docker', 'inspect', DEVICE_NAME], capture=True))[0]
        reused = False
    # Never adopt or change an unrelated container, even when it has the expected name.
    if (info['Config']['Image'] != IMAGE
            or info['Config'].get('Labels', {}).get(DEVICE_LABEL) != 'persistent-v1'
            or f'androidboot.redroid_gpu_node={gpu}' not in info['Config'].get('Cmd', [])):
        raise ValueError('Persistent Android container identity mismatch; operator review required')
    if not info['State']['Running']:
        run(['docker', 'start', DEVICE_NAME])
    device = run(['docker', 'port', DEVICE_NAME, '5555/tcp'], capture=True)
    host, _, port = device.partition(':')
    if host != '127.0.0.1' or not port.isdigit() or not 1 <= int(port) <= 65535:
        raise ValueError('Persistent Android ADB must be loopback-only')
    return device, reused


def clear_app(run, device):
    packages = run(['adb', '-s', device, 'shell', 'pm', 'list', 'packages', APP_ID], capture=True)
    if f'package:{APP_ID}' in packages.splitlines():
        run(['adb', '-s', device, 'uninstall', APP_ID])


def maestro_wrapper(path, maestro, device):
    # Direct adbd access bypasses Dadb's shared-server enumeration (including offline peers).
    host, port = device.split(':')
    path.write_text(f'#!/bin/sh\nexec {shlex.quote(str(maestro))} --host {shlex.quote(host)} --port {port} "$@"\n')
    path.chmod(0o700)


def valid_matrix(directory):
    matrix = json.loads((directory / 'matrix.json').read_text())
    summary = json.loads((directory / 'vi/summary.json').read_text())
    expected = ['01-session', '02-task', '05-notifications', '06-complete-task', '07-complete-task-without-evidence', '04-settings']
    return (matrix == {'results': [{'locale': 'vi', 'status': 0}], 'interrupted': False, 'passed': True}
            and summary.get('interrupted') is False
            and [r['flow'] for r in summary['results']] == expected
            and all(r['status'] == 0 for r in summary['results']))


def disable_animations(run, device):
    scales = {}
    for name in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
        run(['adb', '-s', device, 'shell', 'settings', 'put', 'global', name, '0'])
        value = run(['adb', '-s', device, 'shell', 'settings', 'get', 'global', name], capture=True)
        if float(value) != 0:
            raise ValueError('Android animation scale was not disabled')
        scales[name] = float(value)
    return scales


def main():
    frontend = Path.cwd().resolve()
    work = frontend.parent.parent
    if work.parent != ROOT or len(work.name) != 32 or any(c not in '0123456789abcdef' for c in work.name):
        raise ValueError('GPU device requires an owned worker checkout')
    settings = json.loads((ROOT / 'frontend-tools.json').read_text())
    tools = Path(settings['tools']).resolve()
    reports = frontend / 'test-results/ci/waydroid'
    reports.mkdir(parents=True, exist_ok=False)
    env = os.environ.copy()
    env['PATH'] = f'{tools}/platform-tools:' + env['PATH']
    # adb CLI owns a separate Unix socket; it never starts, stops or enumerates host port 5037.
    env['ADB_SERVER_SOCKET'] = f'localfilesystem:{ROOT}/android-ci-adb.sock'
    env.update(MOBILE_E2E_HOST='local',
               MOBILE_E2E_JAVA_HOME=str(tools / 'jdk-21'), MOBILE_E2E_REPORTS=str(reports),
               STAYFLOW_LOCAL_DEVICE_LEASE='held')
    started = heartbeat = time.monotonic()
    interrupted = False
    child = None
    device = None
    leased = False
    reused = False
    code = 75
    timings = {}

    def cancel(*_):
        nonlocal interrupted
        interrupted = True

    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, cancel)

    def pulse():
        nonlocal heartbeat, interrupted
        ready, _, _ = select.select([sys.stdin.buffer], [], [], 0.2)
        if ready:
            if os.read(sys.stdin.fileno(), 4096):
                heartbeat = time.monotonic()
            else:
                interrupted = True
        if interrupted or time.monotonic() - heartbeat > 10:
            raise ConnectionError('GPU lease heartbeat lost')

    def run(args, timeout=120, capture=False):
        nonlocal child
        # Commands cannot inherit heartbeat input; owner continues draining it.
        captured = tempfile.TemporaryFile(mode='w+') if capture else None
        child = subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL,
                                 stdout=captured,
                                 stderr=subprocess.DEVNULL if capture else None,
                                 start_new_session=True, text=True)
        deadline = time.monotonic() + timeout
        try:
            while child.poll() is None:
                pulse()
                if time.monotonic() > deadline:
                    raise TimeoutError('GPU command timed out')
            if captured:
                captured.seek(0)
            output = captured.read() if captured else ''
            if child.returncode:
                raise subprocess.CalledProcessError(child.returncode, args)
            return output.strip()
        finally:
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGTERM)
                try:
                    child.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    os.killpg(child.pid, signal.SIGKILL)
                    child.wait()
            child = None
            if captured:
                captured.close()

    capacity = (ROOT / 'android-gpu.lock').open('a')
    try:
        fcntl.flock(capacity, fcntl.LOCK_EX | fcntl.LOCK_NB)
        gpu = settings['androidGpuNode']
        if gpu != '/dev/dri/renderD129' or Path('/sys/class/drm/renderD129/device/vendor').read_text().strip() != '0x1002':
            raise ValueError('Provisioned AMD GPU is unavailable')
        for executable in (tools / 'platform-tools/adb', tools / 'native/maestro/bin/maestro'):
            if not os.access(executable, os.X_OK):
                raise ValueError('Provisioned native tools are unavailable')
        run(['docker', 'image', 'inspect', IMAGE], capture=True)
        device, reused = persistent_device(run, gpu)
        leased = True
        wrapper = work / 'maestro-ci-device'
        maestro_wrapper(wrapper, tools / 'native/maestro/bin/maestro', device)
        env['MOBILE_E2E_MAESTRO'] = str(wrapper)
        env['MOBILE_E2E_DEVICE'] = device
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            try:
                run(['adb', 'connect', device], capture=True, timeout=10)
                if run(['adb', '-s', device, 'shell', 'getprop', 'sys.boot_completed'], capture=True, timeout=10) == '1':
                    break
            except subprocess.CalledProcessError:
                pass
            pulse()
        else:
            raise TimeoutError('GPU Android boot timed out')
        renderer = run(['adb', '-s', device, 'shell', 'dumpsys', 'SurfaceFlinger'], capture=True)
        renderer = next((line.strip() for line in renderer.splitlines() if 'GLES:' in line), '')
        if 'AMD' not in renderer or 'SwiftShader' in renderer:
            raise ValueError('Hardware renderer was not verified')
        version = run(['adb', '-s', device, 'shell', 'getprop', 'ro.build.version.release'], capture=True)
        if version != '14':
            raise ValueError('Unexpected Android baseline')
        animation_scales = disable_animations(run, device)
        (reports / 'runtime.json').write_text(json.dumps({'deviceHost': 'test', 'renderer': renderer,
            'animationScales': animation_scales, 'android': version, 'image': IMAGE, 'lease': work.name,
            'device': device, 'container': DEVICE_NAME, 'reused': reused,
            'persistent': True, 'adbIsolation': 'private-unix-socket-and-direct-maestro'}))
        apk = frontend / 'app/mobile/android/app/build/outputs/apk/release/app-release.apk'
        digest = hashlib.sha256(apk.read_bytes()).hexdigest()
        clear_app(run, device)
        run(['adb', '-s', device, 'install', str(apk)])
        (reports / 'apk.json').write_text(json.dumps({'sha256': digest, 'source': env['SOURCE_SHA'], 'abi': 'x86_64'}))
        timings['setup'] = time.monotonic() - started
        # From this point a test failure is final: never disguise it with fallback.
        code = 1
        test_started = time.monotonic()
        run(['node', 'tooling/verification/mobile/run-matrix.mjs'], timeout=1800)
        timings['tests'] = time.monotonic() - test_started
        code = 0 if valid_matrix(reports) else 1
    except ConnectionError:
        interrupted = True
        code = 75
    except (OSError, ValueError, TimeoutError, subprocess.CalledProcessError) as error:
        print(f'GPU lease stopped: {type(error).__name__}', flush=True)
    finally:
        cleanup_started = time.monotonic()
        app_cleared = False
        retained = False
        if leased:
            # Keep the OS and private adb daemon warm, but remove app data and reverse tunnels.
            def cleanup_run(args, capture=False):
                return subprocess.check_output(args, env=env, text=True, timeout=30).strip()
            try:
                clear_app(cleanup_run, device)
                cleanup_run(['adb', '-s', device, 'reverse', '--remove-all'])
                cleanup_run(['adb', 'disconnect', device])
                app_cleared = True
                retained = json.loads(cleanup_run(['docker', 'inspect', DEVICE_NAME]))[0]['State']['Running']
                if not retained:
                    code = 1
            except (OSError, subprocess.SubprocessError):
                code = 1
        timings.update(cleanup=time.monotonic() - cleanup_started, total=time.monotonic() - started)
        (reports / 'cleanup.json').write_text(json.dumps({'lease': work.name, 'container': DEVICE_NAME,
            'persistent': True, 'retained': retained, 'appCleared': app_cleared,
            'released': leased and app_cleared and retained}))
        (reports / 'lease.json').write_text(json.dumps({'leased': leased, 'interrupted': interrupted, 'code': code}))
        (reports / 'timing.json').write_text(json.dumps(timings))
        capacity.close()
    return code


if __name__ == '__main__':
    sys.exit(main())
