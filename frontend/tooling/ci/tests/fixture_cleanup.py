"""Real Docker cancellation test. Creates only disposable, explicitly named probe containers."""
import os
from pathlib import Path
import shlex
import subprocess
import time
import uuid

command = shlex.split(os.environ.get('DOCKER_COMMAND', 'docker'))
image = os.environ.get('PROBE_NODE_IMAGE', 'node:20-bookworm')
script = Path(__file__).resolve().parents[1].joinpath('fixture-watchdog.mjs').read_text()
created = []
volumes = []


def docker(*args):
    return subprocess.check_output([*command, *args], text=True).strip()


def container(*args, name=None):
    identity = docker('run', '-d', '--name', name or 'stayflow-cleanup-probe-' + uuid.uuid4().hex[:12],
                      *args, image, 'node', '-e', 'setInterval(()=>{},1000)')
    created.append(identity)
    return identity


def running(identity):
    return identity in docker('ps', '-q', '--no-trunc').split()


try:
    protected = container()
    protected_fixture = container('--label', f'io.stayflow.ci.owner={protected}')
    for scenario in ('success', 'failure', 'cancel-kill', 'owner-removed', 'runner-teardown'):
        workspace = 'stayflow-cleanup-probe-' + uuid.uuid4().hex[:12]
        docker('volume', 'create', workspace)
        volumes.append(workspace)
        owner = container('-v', workspace + ':/workspace', name=workspace)
        fixture = container('--label', f'io.stayflow.ci.owner={owner}', '-v', '/probe-data',
                            '--network', f'container:{owner}', '-v', workspace + ':/workspace')
        volume = docker('inspect', '--format', '{{range .Mounts}}{{if eq .Destination "/probe-data"}}{{.Name}}{{end}}{{end}}', fixture)
        volumes.append(volume)
        watcher = docker('run', '-d', '--rm', '--mount',
                         f'type=bind,source={os.environ.get("PROBE_DOCKER_SOCKET", "/var/run/docker.sock")},target=/var/run/docker.sock',
                         '-e', f'FIXTURE_OWNER={owner}', '-e', f'FIXTURE_JOB_NAME={workspace}',
                         image, 'node', '--input-type=module', '--eval', script)
        created.append(watcher)
        time.sleep(1)
        assert running(watcher), 'Watchdog must remain alive while owner is running'
        if scenario == 'success':
            docker('rm', '-fv', fixture)
            docker('stop', '-t', '1', owner)
        elif scenario == 'failure':
            docker('stop', '-t', '1', owner)
        elif scenario == 'cancel-kill':
            docker('kill', owner)
        elif scenario == 'owner-removed':
            docker('rm', '-fv', owner)
        else:
            docker('rm', '-fv', fixture)
            docker('rm', '-fv', owner)
            time.sleep(1)
            assert workspace in docker('volume', 'ls', '-q').split(), 'Watchdog raced normal runner teardown'
            docker('volume', 'rm', workspace)
        for _ in range(55):
            remaining = docker('ps', '-aq', '--no-trunc').split()
            if fixture not in remaining and watcher not in remaining:
                break
            time.sleep(1)
        else:
            raise AssertionError(f'{scenario}: leaked fixture/watchdog')
        assert volume not in docker('volume', 'ls', '-q').split(), f'{scenario}: anonymous volume leaked'
        if scenario in ('owner-removed', 'runner-teardown'):
            assert workspace not in docker('volume', 'ls', '-q').split(), 'Shared workspace leaked after forced owner removal'
        else:
            # A stopped owner still owns this volume; simulate the runner's final teardown.
            docker('rm', '-fv', owner)
            docker('volume', 'rm', workspace)
        assert running(protected) and running(protected_fixture), 'Another run was affected'
        print(f'{scenario}: services, anonymous volume and watchdog removed; other run untouched', flush=True)
finally:
    for identity in reversed(created):
        subprocess.run([*command, 'rm', '-fv', identity], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for volume in volumes:
        subprocess.run([*command, 'volume', 'rm', volume], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
