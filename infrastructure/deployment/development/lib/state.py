"""Private per-user instance records and host-wide allocation locking."""
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import stat
import subprocess
import time

PREFIX = 'io.stayflow.dev.'
UID = str(os.getuid())
OWNER = pwd.getpwuid(os.getuid()).pw_name


def default_instance(repo):
    return 'work-' + hashlib.sha256(str(repo).encode()).hexdigest()[:10]


def project_name(instance):
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}', instance):
        raise RuntimeError('Instance must be 1-40 lowercase letters, digits or hyphens.')
    return f'stayflow-dev-u{UID}-{instance}'


def state_root():
    root = Path(os.environ.get('STAYFLOW_DEV_STATE_DIR', str(Path(os.environ.get('XDG_STATE_HOME', str(Path.home() / '.local/state'))) / 'stayflow/development'))).resolve()
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    if root.stat().st_uid != os.getuid():
        raise RuntimeError('Instance state directory belongs to another user.')
    root.chmod(0o700)
    return root


def atomic_json(path, data):
    temporary = path.with_name(path.name + f'.{os.getpid()}.tmp')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'w') as stream:
            json.dump(data, stream, indent=2)
            stream.write('\n')
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


@contextlib.contextmanager
def lock(path, shared=False):
    flags = os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW
    if shared:
        # One lock for all users of this Docker host, even with separate state roots.
        try:
            fd = os.open(path, flags | os.O_EXCL, 0o666)
            os.fchmod(fd, 0o666)
        except FileExistsError:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    else:
        fd = os.open(path, flags, 0o600)
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise RuntimeError('Invalid lifecycle lock file.')
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def port_lock():
    return lock(Path('/tmp/stayflow-development-ports.lock'), shared=True)


def labels(record, kind='app'):
    return {
        PREFIX + 'managed': '1', PREFIX + 'product': 'stayflow',
        PREFIX + 'environment': 'development', PREFIX + 'uid': UID,
        PREFIX + 'owner': OWNER, PREFIX + 'instance': record['instance'],
        PREFIX + 'project': record['project'], PREFIX + 'kind': kind,
        PREFIX + 'worktree': record['worktree'],
        PREFIX + 'created': str(record['created']),
    }


def source_info(repo):
    def git(*args):
        result = subprocess.run(['git', '-C', str(repo), *args], capture_output=True, text=True)
        return result.stdout.strip() if result.returncode == 0 else 'unknown'
    return {'branch': git('branch', '--show-current'), 'commit': git('rev-parse', 'HEAD')}


class Store:
    def __init__(self, instance, repo):
        self.instance = instance
        self.project = project_name(instance)
        self.repo = Path(repo).resolve()
        self.root = state_root()
        self.directory = self.root / self.project
        self.path = self.directory / 'instance.json'

    def locked(self):
        return lock(self.root / (self.project + '.lock'))

    def read(self):
        if not self.path.exists():
            return None
        record = json.loads(self.path.read_text())
        if record.get('uid') != UID or record.get('project') != self.project:
            raise RuntimeError('Instance ownership does not match the current user.')
        return record

    def save(self, record):
        self.directory.mkdir(mode=0o700, exist_ok=True)
        atomic_json(self.path, record)

    def create(self):
        record = self.read()
        if record:
            if record.get('status') == 'destroying':
                raise RuntimeError('Instance is being destroyed; retry after destroy finishes.')
            if record['worktree'] != str(self.repo):
                raise RuntimeError('Instance belongs to another worktree. Select another --instance.')
            return record
        record = {'version': 1, 'uid': UID, 'owner': OWNER, 'instance': self.instance,
                  'project': self.project, 'worktree': str(self.repo),
                  'created': int(time.time()), 'status': 'registered', 'runs': {},
                  **source_info(self.repo)}
        self.save(record)
        return record


def process_identity(pid):
    path = Path('/proc') / str(pid)
    try:
        if path.stat().st_uid != os.getuid():
            return None
        # comm may contain spaces or parentheses; fields after its final ')' are stable.
        fields = (path / 'stat').read_text().rsplit(')', 1)[1].split()
        if fields[0] == 'Z':
            return None
        return {'pid': int(pid), 'start': fields[19]}
    except (FileNotFoundError, ProcessLookupError, PermissionError):
        return None


def alive(identity):
    return process_identity(identity['pid']) == {'pid': identity['pid'], 'start': identity['start']}
