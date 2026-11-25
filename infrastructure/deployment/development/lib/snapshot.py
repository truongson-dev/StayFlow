"""Instance snapshots: the database (pg_dump custom format), the backend's media volume and the replay's guest links,
kept in the private state directory so destroy removes them with the instance."""
import os
import re
import shutil
import subprocess

TAKE = re.compile(r'^[a-z0-9][a-z0-9-]{0,39}$')
PSQL = 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -Atc'
OPERATIONAL = ('bookings', 'cash_shifts', 'inventory_documents')
DEMO_TENANT = 'stayflow-demo-hotel'
SIGN_INS = ('auth_challenges', 'staff_work_shifts')


def compose(store):
    return ['docker', 'compose', '-p', store.project, '-f', str(store.directory / 'compose.json')]


def run(store, args, **io):
    environment = {k: v for k, v in os.environ.items() if not k.startswith('COMPOSE_')}
    result = subprocess.run(compose(store) + args, env=environment, **io)
    if result.returncode:
        raise RuntimeError(f'Compose {args[0]} failed (exit {result.returncode}).')
    return result


def count_rows(store, tables, where='true'):
    sql = ' union all '.join(f'select count(*) from {table} where {where}' for table in tables)
    output = run(store, ['exec', '-T', 'postgres', 'sh', '-c', f'{PSQL} "{sql}"'], capture_output=True, text=True).stdout
    return sum(int(line) for line in output.split())


def operational_rows(store):
    """Rows that only the replay creates; a freshly seeded catalog has none. The Apple review demo tenant that the
    v0.1.3 migration seeds, with a little activity of its own, is not the replay's."""
    return count_rows(store, OPERATIONAL, f"accommodation_id<>'{DEMO_TENANT}'")


def sign_ins(store):
    """Sign-in codes and work shifts already on record, dated at wall time; a freshly seeded catalog has none."""
    return count_rows(store, SIGN_INS)


def directory(store, take):
    if not TAKE.match(take or ''):
        raise RuntimeError('A take name is 1-40 lowercase letters, digits or dashes.')
    return store.directory / 'snapshots' / take


def save(store, take):
    target = directory(store, take)
    target.parent.mkdir(mode=0o700, exist_ok=True)
    target.mkdir(mode=0o700, exist_ok=True)
    with open(target / 'database.dump', 'wb') as out:
        run(store, ['exec', '-T', 'postgres', 'sh', '-c', 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"'], stdout=out)
    with open(target / 'storage.tar', 'wb') as out:
        run(store, ['run', '--rm', '--no-deps', '-T', '--entrypoint', 'tar', 'backend', '-C', '/app/storage', '-cf', '-', '.'],
            stdout=out)
    if (store.directory / 'replay.json').is_file():
        shutil.copyfile(store.directory / 'replay.json', target / 'replay.json')
    for path in target.iterdir():
        path.chmod(0o600)
    return target


def restore(store, take):
    """Stops the backend and replaces the database and media; the caller recreates the backend on wall time."""
    source = directory(store, take)
    if not (source / 'database.dump').is_file() or not (source / 'storage.tar').is_file():
        raise RuntimeError(f'Snapshot {take} not found. Use snapshot list.')
    run(store, ['stop', 'backend'])
    with open(source / 'database.dump', 'rb') as dump:
        run(store, ['exec', '-T', 'postgres', 'sh', '-c',
                    'pg_restore --clean --if-exists --no-owner --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
            stdin=dump)
    with open(source / 'storage.tar', 'rb') as media:
        run(store, ['run', '--rm', '--no-deps', '-T', '--entrypoint', 'sh', 'backend', '-c',
                    'find /app/storage -mindepth 1 -delete && tar -xf - -C /app/storage'], stdin=media)
    if (source / 'replay.json').is_file():
        shutil.copyfile(source / 'replay.json', store.directory / 'replay.json')
        (store.directory / 'replay.json').chmod(0o600)


def takes(store):
    root = store.directory / 'snapshots'
    return sorted(p.name for p in root.iterdir() if p.is_dir()) if root.is_dir() else []
