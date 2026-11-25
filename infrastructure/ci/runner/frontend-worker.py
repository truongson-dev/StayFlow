#!/usr/bin/env python3
"""Host-provisioned frontend lease: isolated browser network and srv Android device."""
import fcntl
import json
import os
from pathlib import Path
import re
import select
import shutil
import signal
import subprocess
import sys
import tarfile
import time

ROOT = Path.home() / '.local/share/stayflow-ci-worker'
LIMITS = {'frontend-checks': 5400, 'frontend-e2e': 5400}


def docker(*args, **kwargs):
    return subprocess.run(['docker', *args], check=True, **kwargs)


def stop(child):
    if child is None or child.poll() is not None:
        return
    os.killpg(child.pid, signal.SIGTERM)
    try:
        child.wait(timeout=20)
    except subprocess.TimeoutExpired:
        os.killpg(child.pid, signal.SIGKILL)
        child.wait()


def execute(work, phase, request, clone_url):
    """Caller holds the lease lock and has validated source/run identity and the clone URL."""
    settings = json.loads((ROOT / 'frontend-tools.json').read_text())
    tools = Path(settings['tools']).resolve()
    cache = Path(settings['cache']).resolve()
    cache.mkdir(parents=True, exist_ok=True)
    lane = phase.removeprefix('frontend-')
    with (ROOT / f'{phase}.lock').open('a') as capacity:
        try:
            fcntl.flock(capacity, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 75
        return run(work, phase, lane, request, clone_url, tools, cache)


def run(work, phase, lane, request, clone_url, tools, cache):
    identity = request['identity']
    sha = identity['CI_SOURCE_SHA']
    if not re.fullmatch(r'[a-f0-9]{40}', sha):
        raise ValueError('Invalid source')
    environment = request.get('environment', {})
    if set(environment) - {'APPS', 'SUITE', 'MODE', 'FE_TEST_SELECTION', 'SOURCE_SHA'}:
        raise ValueError('Unsupported frontend environment')
    apps = json.loads(environment.get('APPS', '[]'))
    if not apps or any(a not in ['console', 'extension', 'mobile', 'pwa'] for a in apps):
        raise ValueError('Invalid frontend apps')
    if lane == 'e2e' and (environment.get('MODE') != 'check' or environment.get('SUITE') not in ['smoke', 'full']):
        raise ValueError('Remote worker accepts checks only')
    repo = work / 'repo'
    if repo.exists():
        raise ValueError('Lease already used')
    device = request.get('device', {})
    if set(device) - {'WAYDROID_HOST', 'WAYDROID_SSH_KEY', 'WAYDROID_KNOWN_HOSTS'}:
        raise ValueError('Unsupported device environment')
    if request.get('build_secrets'):
        raise ValueError('Frontend leases take no build secrets')
    log = (work / 'frontend.log').open('w')
    name = f'stayflow-remote-{work.name}'
    container = None
    native = None
    child = None
    started = time.monotonic()
    heartbeat = started
    native_started = False
    native_host = None
    disconnected = False
    code = 1
    hostenv = os.environ.copy()
    hostenv.update(PATH=f'{tools}/bin:{tools}/node-v24.15.0-linux-x64/bin:{hostenv["PATH"]}',
                   COREPACK_HOME=str(tools / 'corepack'), JAVA_HOME=str(tools / 'jdk-21'),
                   PYTHONPATH=str(tools / 'python'), CI='true', STAYFLOW_DEV_ENV='provided',
                   STAYFLOW_BUILD_ENV='provided', SOURCE_SHA=sha,
                   MAVEN_USER_HOME=str(cache / 'maven'), MAVEN_ARGS=f'-Dmaven.repo.local={cache}/m2')
    hostenv.update(environment)

    def supervise(command, env=hostenv, cwd=work, device_ready=False):
        nonlocal child, heartbeat, disconnected, native, native_started, native_host
        child = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        try:
            while child.poll() is None:
                ready, _, _ = select.select([sys.stdin.buffer], [], [], 1)
                if ready:
                    if not os.read(sys.stdin.fileno(), 4096):
                        disconnected = True
                        return 75
                    heartbeat = time.monotonic()
                if time.monotonic() - heartbeat > 10 or time.monotonic() - started > LIMITS[phase]:
                    disconnected = True
                    return 75
                if device_ready:
                    directory = repo / 'frontend/test-results/ci'
                    pending = directory / 'remote-device-request.json'
                    if pending.exists() and not native_started:
                        plan = json.loads(pending.read_text())
                        if plan.get('source') != sha:
                            raise ValueError('Device request source mismatch')
                        native_started = True
                        docker('exec', name, 'chown', '-R', f'{os.getuid()}:{os.getgid()}', str(directory), stdout=log, stderr=log)
                        native_host = 'test'
                        native = subprocess.Popen(['python3', str(ROOT / 'android-gpu.py')],
                                                  cwd=repo / 'frontend', env=hostenv, stdin=subprocess.PIPE,
                                                  stdout=log, stderr=log, start_new_session=True)
                    if native and native.poll() is None and native_host == 'test':
                        try:
                            native.stdin.write(b'.')
                            native.stdin.flush()
                        except BrokenPipeError:
                            pass
                    if native and native.poll() == 75 and native_host == 'test':
                        native.stdin.close()
                        # Keep the failed infrastructure attempt visible; never retry assertion failures.
                        (directory / 'waydroid').rename(directory / 'gpu-attempt')
                        native_host = 'srv'
                        nativeenv = hostenv | device
                        print('GPU unavailable; falling back to srv device', file=log, flush=True)
                        native = subprocess.Popen(['node', 'tooling/ci/waydroid.mjs'],
                                                  cwd=repo / 'frontend', env=nativeenv, stdin=subprocess.DEVNULL,
                                                  stdout=log, stderr=log, start_new_session=True)
                    if native and native.poll() is not None:
                        target = directory / 'remote-device-result.json'
                        if not target.exists():
                            staging = target.with_suffix('.tmp')
                            staging.write_text(json.dumps({'source': sha, 'code': native.returncode, 'deviceHost': native_host}))
                            staging.replace(target)
            return child.returncode
        finally:
            stop(child)
            child = None

    try:
        repo.mkdir()
        for args in [['git', 'init', str(repo)], ['git', '-C', str(repo), 'fetch', '--depth=1', clone_url, sha],
                     ['git', '-C', str(repo), 'checkout', '--detach', 'FETCH_HEAD']]:
            code = supervise(args)
            if code:
                return code
        # A successful checkout does not mean container setup or the frontend lane ran.
        code = 1
        actual = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=repo, text=True).strip()
        if actual != sha:
            raise ValueError('Worker checkout source mismatch')
        config = json.loads((repo / 'frontend/tooling/ci/config.json').read_text())
        # Docker classic imports retain config digests, not registry manifest aliases.
        image_map = json.loads((ROOT / 'frontend-tools.json').read_text()).get('imageConfigs', {})
        android_config = image_map.get(config['androidImage'], '') if lane == 'e2e' and 'mobile' in apps else ''
        if android_config:
            if not re.fullmatch(r'sha256:[a-f0-9]{64}', android_config):
                raise ValueError('Invalid provisioned Android config digest')
            subprocess.run(['docker', 'image', 'inspect', android_config], check=True, stdout=log, stderr=log)
        # Dependency caches persist; each lane holds its capacity lock for writable compiler caches.
        links = [('frontend/.ci-gradle', cache / 'gradle'), ('frontend/.turbo', cache / lane / 'turbo')]
        for relative, target in links:
            target.mkdir(parents=True, exist_ok=True)
            (repo / relative).symlink_to(target, target_is_directory=True)
        for app in ['console', 'pwa']:
            target = cache / app / 'next'
            dest = repo / f'frontend/app/{app}/.next/cache'
            if target.exists():
                shutil.copytree(target, dest, dirs_exist_ok=True)
        common = hostenv | {
            'HOME': str(cache / lane / 'home'), 'npm_config_store_dir': str(cache / 'pnpm'),
            'RUNNER_TEMP': '/tmp', 'PLAYWRIGHT_BROWSERS_PATH': '/ms-playwright',
            'FE_REMOTE_DEVICE': 'true', 'FE_REMOTE_CACHE': str(cache),
            'FE_REMOTE_ANDROID_IMAGE': android_config,
            'FE_BUILD_WORKERS': '3', 'FE_SERVICE_WORKERS': '3', 'FE_BROWSER_SHARDS': '8',
            'FE_UNIT_WORKERS': '8', 'CI_ANDROID_WORKERS': '8', 'CI_METRO_WORKERS': '4',
            'CI_CMAKE_WORKERS': '4', 'NODE_OPTIONS': '--max-old-space-size=1536',
            'CI_BACKEND_REUSE': 'false', 'FE_EVENT_NAME': identity.get('CI_EVENT', ''),
            'GIT_CONFIG_COUNT': '1', 'GIT_CONFIG_KEY_0': 'safe.directory', 'GIT_CONFIG_VALUE_0': str(repo),
        }
        # Only explicit tool/config inputs enter the container; never the host's credentials.
        names = set(environment) | {'PATH', 'HOME', 'COREPACK_HOME', 'JAVA_HOME', 'CI', 'STAYFLOW_DEV_ENV',
                 'STAYFLOW_BUILD_ENV', 'SOURCE_SHA', 'MAVEN_USER_HOME', 'MAVEN_ARGS', 'npm_config_store_dir',
                 'RUNNER_TEMP', 'PLAYWRIGHT_BROWSERS_PATH', 'FE_REMOTE_DEVICE', 'FE_REMOTE_CACHE',
                 'FE_BUILD_WORKERS', 'FE_SERVICE_WORKERS', 'FE_BROWSER_SHARDS', 'FE_UNIT_WORKERS', 'FE_REMOTE_ANDROID_IMAGE',
                 'CI_ANDROID_WORKERS', 'CI_METRO_WORKERS', 'CI_CMAKE_WORKERS', 'NODE_OPTIONS',
                 'CI_BACKEND_REUSE', 'FE_EVENT_NAME', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0'}
        envargs = [arg for key in sorted(names) for arg in ['--env', key]]
        docker('run', '--detach', '--init', '--shm-size=1g', '--name', name,
               '--label', f'io.stayflow.ci.remote={work.name}',
               '--mount', f'type=bind,source={repo},target={repo}',
               '--mount', f'type=bind,source={tools},target={tools},readonly',
               '--mount', f'type=bind,source={cache},target={cache}',
               '--mount', 'type=bind,source=/var/run/docker.sock,target=/var/run/docker.sock',
               '--workdir', str(repo / 'frontend'), *envargs, config['playwrightImage'],
               'sleep', 'infinity', env=common, stdout=log, stderr=log)
        container = subprocess.check_output(['docker', 'inspect', '--format', '{{.Id}}', name], text=True).strip()
        command = ['docker', 'exec', name, 'node', 'tooling/ci/remote-entry.mjs', lane]
        code = supervise(command, device_ready=lane == 'e2e')
    finally:
        stop(child)
        stop(native)
        if container:
            # Never touch another job's fixtures or caches.
            cleanup = [
                ['exec', name, 'node', 'tooling/ci/cleanup.mjs', '--fixtures-only'],
                ['exec', name, 'chown', '-R', f'{os.getuid()}:{os.getgid()}', str(repo)],
                ['rm', '--force', name],
            ]
            for args in cleanup:
                try:
                    outcome = subprocess.run(['docker', *args], stdout=log, stderr=log, timeout=60)
                    if outcome.returncode and code == 0:
                        code = 1
                except subprocess.TimeoutExpired:
                    code = 1
        log.close()
        if repo.exists() and lane == 'e2e':
            for app in ['console', 'pwa']:
                source = repo / f'frontend/app/{app}/.next/cache'
                target = cache / app / 'next'
                if source.exists():
                    shutil.copytree(source, target, dirs_exist_ok=True)
        result = {'phase': phase, 'identity': identity, 'lease': work.name,
                  'hostname': os.uname().nodename, 'code': 75 if disconnected else code,
                  'seconds': time.monotonic() - started, 'deviceHost': native_host if native_started else None}
        (work / f'{phase}.json').write_text(json.dumps(result))
        with tarfile.open(work / f'{phase}.tar.gz', 'w:gz') as archive:
            archive.add(work / f'{phase}.json', arcname='remote-result.json')
            archive.add(work / 'frontend.log', arcname='frontend/test-results/ci/remote-worker.log')
            for relative in ['frontend/test-results/ci', 'frontend/test-results/builds']:
                target = repo / relative
                if target.exists():
                    archive.add(target, arcname=relative)
    return result['code']

