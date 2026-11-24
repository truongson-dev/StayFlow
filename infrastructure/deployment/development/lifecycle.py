#!/usr/bin/env python3
"""Per-user StayFlow feature instances; Docker labels are the cleanup boundary."""
from datetime import date, datetime, timedelta, timezone
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time
import uuid
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).parent / 'lib'))
from state import (PREFIX, UID, Store, alive, default_instance, labels, port_lock,
                   process_identity, project_name, source_info, state_root)
from compose import (BUILT_SERVICES, allocate_ports, compose_command, docker,
                     generated_config, inspect_objects, new_secrets, occupied_assignments,
                     reserve_ports, reserve_assignment, resolve_base, save_config)
import snapshot

REPO = Path(__file__).resolve().parents[3]
HELP = '''Usage: ./infrastructure/deployment/development/compose.sh [--instance NAME] COMMAND [ARGS]

  up [-d] [--build] [SERVICE...]  Start this worktree's isolated instance (detached)
  build [SERVICE...]             Build instance-specific images from this worktree
  rebuild [SERVICE...]           Build and start in background
  recreate [SERVICE...]          Recreate with current env, using existing images
  down                          Remove app containers; retain data and assigned ports
  stop | start | restart        Normal Compose lifecycle for this instance
  status | ps | logs | exec      Inspect/use this instance
  list                          List managed instances, owners, worktrees and URLs
  urls                          Show this instance's endpoint URLs
  frontend-env APP              Resolve app endpoints for this worktree (no Docker access)
  frontend APP [ARGS...]        Start this instance's Mobile/Extension/web dev server
  test [COMMAND ARGS...]         Run frontend headless suite, or a custom test command
  replay [--business-date DATE] [--history-days N]
                                Play two weeks of hotel operations through the API on a
                                freshly seeded instance (about an hour; restarts the backend)
  replay --prime                After a restore: fresh holds and guest requests for a take
  snapshot save|restore TAKE     Save or restore the database and task media
  snapshot list                 List this instance's snapshots
  destroy --yes                  Remove this instance, fixtures, volumes and image tags
  destroy --all --yes            Remove every managed instance of this Unix user
  help                          Show help without accessing Docker or env

Default instance is derived from the current worktree path. Names are scoped by
Unix UID; the same name in another worktree is refused. up/rebuild/recreate run
in the background. Other Compose subcommands are forwarded to this instance.
Backend, PWA, Console and LiveKit sleep after 30 minutes without traffic and wake on the next request;
STAYFLOW_DEV_IDLE_MINUTES=N sets the time at up/rebuild/recreate waker (0 never sleeps).
State: $XDG_STATE_HOME/stayflow/development (or ~/.local/state/stayflow/development).
Env: /etc/stayflow; override with STAYFLOW_DEVELOPMENT_ENV_DIR. destroy never sweeps
unlabelled legacy containers or another Unix user's resources.
'''


def resource_ids(kind, project=None, owner=True):
    args = ['ps', '-aq'] if kind == 'container' else [kind, 'ls', '-q']
    for key, value in [('managed', '1'), ('product', 'stayflow'), ('environment', 'development')]:
        args += ['--filter', f'label={PREFIX}{key}={value}']
    if owner:
        args += ['--filter', f'label={PREFIX}uid={UID}']
    if project:
        args += ['--filter', f'label={PREFIX}project={project}']
    return list(dict.fromkeys(docker(*args).split()))


def inspected(kind, ids):
    return inspect_objects(kind, ids)


def instance_resources(project):
    return {kind: resource_ids(kind, project) for kind in ['container', 'volume', 'network']}


def list_instances(json_output=False):
    rows = {}
    for file in state_root().glob('*/instance.json'):
        r = json.loads(file.read_text())
        rows[r['project']] = {k: r.get(k) for k in ['project', 'instance', 'owner', 'worktree', 'branch', 'commit', 'status', 'urls']}
    for kind in ['container', 'volume', 'network', 'image']:
        for item in inspected(kind, resource_ids(kind, owner=False)):
            lab = item.get('Config', {}).get('Labels', {}) if kind in ['container', 'image'] else item.get('Labels', {})
            p = lab[PREFIX + 'project']
            rows.setdefault(p, {'project': p, 'instance': lab.get(PREFIX+'instance'),
                               'owner': lab.get(PREFIX+'owner'), 'worktree': lab.get(PREFIX+'worktree'),
                               'status': 'tracked-by-labels'})
            rows[p][kind + 's'] = rows[p].get(kind + 's', 0) + 1
            if kind == 'container':
                states = rows[p].setdefault('container_states', [])
                states.append(item['Name'].lstrip('/') + ':' + item['State']['Status'])
    if json_output:
        print(json.dumps(list(rows.values()), indent=2))
        return
    if not rows:
        print('No managed development instances.')
        return
    print('OWNER\tINSTANCE\tSTATE\tCONTAINERS\tAPI\tWORKTREE')
    for row in sorted(rows.values(), key=lambda value: value['project']):
        api = (row.get('urls') or {}).get('api', '-')
        print('\t'.join(str(value) for value in [row.get('owner') or '?', row['instance'], row['status'], row.get('containers', 0), api, row.get('worktree') or '?']))


def owned_projects():
    instances = {json.loads(file.read_text())['instance'] for file in state_root().glob('*/instance.json')}
    for kind in ['container', 'volume', 'network', 'image']:
        for item in inspected(kind, resource_ids(kind)):
            lab = item.get('Config', {}).get('Labels', {}) if kind in ['container', 'image'] else item.get('Labels', {})
            if project_name(lab[PREFIX+'instance']) != lab[PREFIX+'project']:
                raise RuntimeError('Inconsistent ownership labels; refusing cleanup.')
            instances.add(lab[PREFIX+'instance'])
    return sorted(instances)


def signal_process(identity, value):
    if alive(identity):
        try:
            if identity.get('group') and os.getpgid(identity['pid']) == identity['pid']:
                os.killpg(identity['pid'], value)
            else:
                os.kill(identity['pid'], value)
        except ProcessLookupError:
            pass


def launch_process(store, args, cwd, env):
    run = uuid.uuid4().hex
    with store.locked():
        record = store.create()
        record['runs'][run] = {'runner': process_identity(os.getpid()), 'children': []}
        child = subprocess.Popen(args, cwd=cwd, env=env, start_new_session=True)
        identity = process_identity(child.pid)
        if identity:
            identity['group'] = os.getpgid(identity['pid']) == identity['pid']
            record['runs'][run]['children'].append(identity)
        store.save(record)
    try:
        return child.wait()
    finally:
        if child.poll() is None:
            signal_process(identity, signal.SIGTERM)
        with store.locked():
            record = store.read()
            if record:
                record['runs'].pop(run, None)
                store.save(record)


def check_consumers(resources):
    containers = set(resources['container'])
    # Do not remove even a managed volume/network if an outside container uses it.
    for volume in resources['volume']:
        users = set(docker('ps', '-aq', '--filter', 'volume=' + volume).split())
        if not users <= containers:
            raise RuntimeError(f'Volume {volume} has an outside consumer; cleanup stopped.')
    full_ids = {item['Id'] for item in inspected('container', list(containers))}
    for network in inspected('network', resources['network']):
        if not set(network.get('Containers', {})) <= full_ids:
            raise RuntimeError('Instance network has an outside consumer; cleanup stopped.')
    return containers


def destroy(store):
    with store.locked():
        record = store.read()
        if record:
            operation = record.get('operation')
            if operation and alive(operation) and operation['pid'] != os.getpid():
                raise RuntimeError('Another operation is destroying this instance.')
            record.update(status='destroying', operation=process_identity(os.getpid()))
            store.save(record)
    check_consumers(instance_resources(store.project))
    # Release the lock so signalled fixture runners can finish their own cleanup.
    runs = (record or {}).get('runs', {})
    processes = [p for run in runs.values() for p in [run['runner'], *run.get('children', [])]]
    for identity in processes:
        signal_process(identity, signal.SIGTERM)
    deadline = time.monotonic() + 10
    while any(alive(p) for p in processes) and time.monotonic() < deadline:
        time.sleep(0.1)
    for identity in processes:
        signal_process(identity, signal.SIGKILL)
    resources = instance_resources(store.project)
    containers = check_consumers(resources)
    if containers:
        docker('rm', '-f', '-v', *sorted(containers))
    for volume in resources['volume']:
        docker('volume', 'rm', volume)
    for network in resources['network']:
        docker('network', 'rm', network)
    # Remove only this instance's tags; never delete shared vendor images by ID.
    for service in BUILT_SERVICES:
        tag = f'{store.project}-{service}:dev'
        if subprocess.run(['docker', 'image', 'inspect', tag], capture_output=True).returncode == 0:
            docker('image', 'rm', tag)
    for image in inspected('image', resource_ids('image', store.project)):
        if not image.get('RepoTags') and not docker('ps', '-aq', '--filter', 'ancestor=' + image['Id']).split():
            docker('image', 'rm', image['Id'])
    if any(instance_resources(store.project).values()):
        raise RuntimeError('Resources remain; keeping the instance record for retry.')
    with store.locked():
        if store.directory.exists():
            shutil.rmtree(store.directory)
    print(f'Destroyed {store.project} (including fixtures and data).')


def fixture_command(store, command, args):
    with store.locked():
        if command == 'fixture-end':
            record = store.read()
            if record:
                record['runs'].pop(args[0], None)
                store.save(record)
            return
        record = store.create()
        if command == 'fixture-context':
            identity = process_identity(int(args[0]))
            if not identity:
                raise RuntimeError('Cannot register this fixture runner PID.')
            run = uuid.uuid4().hex
            record['runs'][run] = {'runner': identity, 'children': []}
            store.save(record)
            print(json.dumps({'run': run, 'instance': store.instance, 'project': store.project,
                              'labels': labels(record, 'fixture')}))
        elif command == 'fixture-process':
            run, pid = args
            if run not in record['runs']:
                raise RuntimeError('Fixture run is no longer registered.')
            identity = process_identity(int(pid))
            if not identity:
                raise RuntimeError('Fixture child is not owned by this user.')
            identity['group'] = os.getpgid(identity['pid']) == identity['pid']
            record['runs'][run]['children'].append(identity)
            store.save(record)
        else:
            raise RuntimeError('Unknown fixture operation.')


def missing_instance(instance):
    """Names the instance that was looked up and the ones that exist, since a worktree derives its own default name."""
    known = []
    for file in sorted(state_root().glob('*/instance.json')):
        record = json.loads(file.read_text())
        known.append(f"  {record.get('instance')}\t{record.get('status', '?')}\t{record.get('worktree') or '?'}")
    lines = [f"Instance '{instance}' is not running for this worktree"
             + (' (the default name derived from its path).' if instance == default_instance(REPO) else '.')]
    if known:
        lines += ['Instances on this machine:', *known,
                  'Pick one with --instance NAME (or STAYFLOW_DEV_INSTANCE=NAME), or create this one with up --build.']
    else:
        lines.append('No instance exists yet; create one with up --build.')
    return '\n'.join(lines)


def ready_record(store):
    with store.locked():
        record = store.read()
    if not record or record.get('status') != 'ready' or 'ports' not in record:
        raise RuntimeError(missing_instance(store.instance))
    if record['worktree'] != str(REPO):
        raise RuntimeError('Instance belongs to another worktree.')
    return record


def recreate_backend(instance, clock_offset=None):
    """Recreate through this script, so the generated config always carries the offset (or none) it was given."""
    env = {key: value for key, value in os.environ.items() if key != 'STAYFLOW_DEV_CLOCK_OFFSET'}
    if clock_offset:
        env['STAYFLOW_DEV_CLOCK_OFFSET'] = clock_offset
    result = subprocess.run([sys.executable, str(Path(__file__).resolve()), '--instance', instance, 'recreate', 'backend'],
                            env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if result.returncode:
        raise RuntimeError('Backend recreate failed: ' + result.stderr.strip()[-500:])


def replay_command(store, instance, args):
    from replay import run
    options = {'--business-date': None, '--history-days': '14'}
    prime = '--prime' in args
    rest = [a for a in args if a != '--prime']
    while rest:
        if rest[0] not in options or len(rest) < 2:
            raise RuntimeError('Usage: replay [--business-date YYYY-MM-DD] [--history-days N] | replay --prime')
        options[rest[0]], rest = rest[1], rest[2:]
    record = ready_record(store)
    backend = f'http://127.0.0.1:{record["ports"]["backend"]}'
    mail = f'http://{record["bind_address"]}:{record["ports"]["mail"]}'
    if prime:
        run.prime(backend, mail, store.directory)
        return 0
    wall = datetime.now(timezone(timedelta(hours=7)))
    today = date.fromisoformat(options['--business-date']) if options['--business-date'] else wall.date()
    history = int(options['--history-days'])
    if not 2 <= history <= 14:
        raise RuntimeError('--history-days must be between 2 and 14.')
    if today > wall.date() or (today == wall.date() and wall.hour < 6):
        raise RuntimeError('The business date has not started yet (it opens at 06:00).')
    if (wall.date() - today).days > 7:
        raise RuntimeError('Replay at most 7 days back; the development clock offset is limited to 31 days.')
    if snapshot.operational_rows(store):
        raise RuntimeError('Replay needs a freshly seeded instance: destroy --yes, then up --build.')
    # Sign-in codes and work shifts made at wall time lie in the replay's future: every replayed sign-in of those accounts
    # would meet a resend cooldown of about two weeks. Authentication stays as it is; the replay runs first instead.
    if snapshot.sign_ins(store):
        raise RuntimeError('Someone has already signed in to this instance, so the replay could not sign in on its earlier '
                           'clock. Run replay right after up, before anyone signs in: destroy --yes, up --build, replay.')
    run.replay(today, backend, mail, lambda offset: recreate_backend(instance, offset), store.directory, history)
    return 0


def snapshot_command(store, instance, args):
    if args == ['list']:
        print('\n'.join(snapshot.takes(store)))
        return 0
    if len(args) != 2 or args[0] not in ['save', 'restore']:
        raise RuntimeError('Usage: snapshot save|restore TAKE | snapshot list')
    ready_record(store)
    if args[0] == 'save':
        snapshot.save(store, args[1])
        print(f'Saved snapshot {args[1]}.')
        return 0
    snapshot.restore(store, args[1])
    recreate_backend(instance)
    print(f'Restored snapshot {args[1]}; the backend restarts on wall time.')
    return 0


def make_plan(store, check_ports, clock_offset=''):
    record = store.create()
    base = resolve_base(store.repo)
    reserved = occupied_assignments()
    for file in store.root.glob('*/instance.json'):
        r = json.loads(file.read_text())
        if r['project'] != store.project:
            reserved.update(r.get('ports', {}).values())
    sockets = []
    if 'ports' not in record:
        record['ports'], sockets = allocate_ports(reserved)
    elif check_ports:
        # Existing instance containers already reserve their ports. Stopped/down
        # instances must pass the OS binding check again before startup.
        running = docker('ps', '-q', '--filter', f'label={PREFIX}project={store.project}').split()
        if not running:
            sockets = reserve_ports(record['ports'])
    credentials = record.setdefault('secrets', {})
    for key, value in new_secrets().items():
        credentials.setdefault(key, value)
    record.update(source_info(store.repo))
    config = generated_config(base, record, clock_offset)
    store.save(record)
    save_config(store, config)
    return record, sockets


def main():
    args = sys.argv[1:]
    instance = os.environ.get('STAYFLOW_DEV_INSTANCE', default_instance(REPO))
    if args[:1] == ['--instance']:
        if len(args) < 3:
            raise RuntimeError('--instance requires NAME and COMMAND.')
        instance, args = args[1], args[2:]
    command = args.pop(0) if args else 'help'
    if command in ['help', '-h', '--help']:
        print(HELP)
        return 0
    if command == 'list':
        list_instances(json_output='--json' in args)
        return 0
    store = Store(instance, REPO)
    if command == 'frontend-env':
        if len(args) != 1 or args[0] not in ['extension', 'mobile', 'pwa', 'console']:
            raise RuntimeError('Usage: frontend-env APP')
        record = store.read()
        if not record or 'urls' not in record or 'ports' not in record:
            raise RuntimeError('Instance not configured. Run compose.sh up first.')
        if record['worktree'] != str(REPO):
            raise RuntimeError('Instance belongs to another worktree.')
        if record.get('status') == 'destroying':
            raise RuntimeError('Instance is being destroyed.')
        app = args[0]
        origin = record['urls']['api'] if app in ['mobile', 'extension'] else f'http://127.0.0.1:{record["ports"]["backend"]}'
        result = {'api': origin, 'console': record['urls']['console']}
        print(json.dumps(result))
        return 0
    if command.startswith('fixture-'):
        fixture_command(store, command, args)
        return 0
    if command == 'destroy':
        if set(args) not in [{'--yes'}, {'--yes', '--all'}] or len(args) != len(set(args)):
            raise RuntimeError('Use destroy --yes or destroy --all --yes.')
        for name in owned_projects() if '--all' in args else [instance]:
            destroy(Store(name, REPO))
        return 0
    if command == 'test':
        default_test = not args
        if default_test:
            args = ['node', 'tooling/verification/run-headless-live.mjs']
        with store.locked():
            store.create()
        env = {**os.environ, 'STAYFLOW_DEV_INSTANCE': instance}
        return launch_process(store, args, REPO / 'frontend' if default_test else REPO, env)
    if command == 'frontend':
        if not args or args[0] not in ['mobile', 'extension', 'pwa', 'console']:
            raise RuntimeError('Usage: frontend mobile|extension|pwa|console [dev args]')
        with store.locked():
            record = store.read()
        if not record or 'urls' not in record:
            raise RuntimeError('Create this instance with up first.')
        if record['worktree'] != str(REPO):
            raise RuntimeError('Run frontend from the instance worktree.')
        app = args.pop(0)
        origin = record['urls']['api'] if app in ['mobile', 'extension'] else f'http://127.0.0.1:{record["ports"]["backend"]}'
        port = record['ports']['metro_dev' if app == 'mobile' else app + '_dev']
        env = {**os.environ, 'STAYFLOW_DEV_INSTANCE': instance, 'STAYFLOW_DEV_API_URL': origin, 'STAYFLOW_DEV_CONSOLE_URL': record['urls']['console'], 'STAYFLOW_DEV_FRONTEND_PORT': str(port)}
        package = app
        return launch_process(store, ['pnpm', '--filter', '@repo/' + package, 'dev', *([] if app == 'extension' else ['--port', str(port)]), *args], REPO / 'frontend', env)
    if command == 'urls':
        with store.locked():
            record = store.read()
        if not record or 'urls' not in record:
            raise RuntimeError('Instance has no port assignment yet. Run build or up first.')
        urls = dict(record['urls'])
        host = urlsplit(urls['api']).hostname
        urls['mailpit'] = f'http://{host}:{record["ports"]["mail"]}'
        print(json.dumps(urls, indent=2))
        return 0
    creating = command in ['up', 'build', 'rebuild', 'recreate', 'config', 'run']
    if command.startswith('-'):
        raise RuntimeError('Put a Compose command first; project/file options are managed by this script.')
    # A dev clock offset applies only to the backend being recreated; any other command gets wall time again.
    clock_offset = os.environ.get('STAYFLOW_DEV_CLOCK_OFFSET', '').strip()
    if clock_offset and (command, args) != ('recreate', ['backend']):
        raise RuntimeError('STAYFLOW_DEV_CLOCK_OFFSET applies only to: recreate backend')
    if command == 'replay':
        return replay_command(store, instance, args)
    if command == 'snapshot':
        return snapshot_command(store, instance, args)
    if creating:
        with store.locked():
            with port_lock():
                record, sockets = make_plan(store, command in ['up', 'rebuild', 'recreate'], clock_offset)
                try:
                    if command != 'config':
                        reserve_assignment(record)
                finally:
                    for sock in sockets:
                        sock.close()
            try:
                if command in ['rebuild', 'recreate']:
                    cmd = ['up', '-d', '--build' if command == 'rebuild' else '--force-recreate']
                    if command == 'recreate':
                        cmd += ['--no-build']
                    cmd += args
                elif command == 'up':
                    cmd = ['up', '-d', *args]
                else:
                    cmd = [command, *args]
                for sock in sockets:
                    sock.close()
                result = compose_command(store, cmd)
                record['status'] = ('ready' if command in ['up', 'rebuild', 'recreate'] else 'configured') if result == 0 else 'failed'
                store.save(record)
                if command in ['up', 'rebuild', 'recreate']:
                    print(json.dumps(record['urls'], indent=2))
                return result
            finally:
                for sock in sockets:
                    sock.close()
    with store.locked():
        record = store.read()
        if not record or not (store.directory / 'compose.json').is_file():
            raise RuntimeError(missing_instance(instance))
        if record.get('status') == 'destroying':
            raise RuntimeError('Instance cleanup is incomplete; retry destroy first.')
        cmd = ['ps', '-a', *args] if command == 'status' else [command, *args]
        if command in ['down', 'stop', 'start', 'restart', 'rm', 'pull']:
            result = compose_command(store, cmd)
            record['status'] = {'down': 'down', 'stop': 'stopped', 'start': 'ready', 'restart': 'ready'}.get(command, record['status']) if result == 0 else 'failed'
            store.save(record)
            return result
        # read/follow commands must not block destroy behind an instance lock.
    return compose_command(store, cmd)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
    except (RuntimeError, OSError, ValueError, KeyError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
