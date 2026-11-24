"""Resolve the shared template into an isolated, private Compose configuration."""
import base64
import copy
import json
import os
from pathlib import Path
import re
import secrets
import socket
import stat
import subprocess

from state import PREFIX, atomic_json, labels

PORT_KEYS = ['postgres', 'backend', 'mail', 'api', 'guest', 'console',
             'livekit', 'rtc_tcp', 'rtc_udp', 'extension_dev', 'metro_dev',
             'pwa_dev', 'console_dev']
BUILT_SERVICES = ['backend', 'pwa', 'console']


def docker(*args, capture=True):
    result = subprocess.run(['docker', *args], capture_output=capture, text=True)
    if result.returncode:
        raise RuntimeError(f'Docker {args[0]} failed (exit {result.returncode}).')
    return result.stdout if capture else ''


def inspect_objects(kind, ids):
    if not ids:
        return []
    args = ['docker', *(['inspect'] if kind == 'container' else [kind, 'inspect']), *ids]
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode and 'no such' not in result.stderr.lower():
        raise RuntimeError(f'Docker {kind} inspection failed.')
    return json.loads(result.stdout or '[]')


def resolve_base(repo):
    directory = Path(os.environ.get('STAYFLOW_DEVELOPMENT_ENV_DIR', '/etc/stayflow'))
    if not directory.is_absolute():
        raise RuntimeError('STAYFLOW_DEVELOPMENT_ENV_DIR must be absolute.')
    args = ['compose']
    for app in ['deployment', 'backend', 'pwa', 'console']:
        file = directory / (app + '.development.env')
        if not file.is_file() or not os.access(file, os.R_OK):
            raise RuntimeError(f'Cannot read development env: {file}')
        args += ['--env-file', str(file)]
    args += ['-f', str(repo / 'infrastructure/deployment/development/docker-compose.yml'), 'config', '--format', 'json']
    def unescape(value):
        if isinstance(value, str):
            return value.replace('$$', '$')
        if isinstance(value, list):
            return [unescape(item) for item in value]
        if isinstance(value, dict):
            return {key: unescape(item) for key, item in value.items()}
        return value
    return unescape(json.loads(docker(*args)))


def reserve_ports(ports):
    sockets = []
    try:
        for key, port in ports.items():
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM if key == 'rtc_udp' else socket.SOCK_STREAM)
            sockets.append(sock)
            if key != 'rtc_udp':
                # Completed API connections can leave TIME_WAIT after down. A real TCP
                # listener must still fail, including listeners using SO_REUSEADDR.
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(('0.0.0.0', port))
            if key != 'rtc_udp':
                sock.listen(1)
        return sockets
    except OSError:
        for sock in sockets:
            sock.close()
        raise RuntimeError('An assigned port is busy. Stop its outside consumer or create another instance; URLs were not changed.') from None


def allocate_ports(reserved):
    for start in range(21000, 30000, 16):
        ports = {key: start + index for index, key in enumerate(PORT_KEYS)}
        if set(ports.values()) & reserved:
            continue
        try:
            sockets = reserve_ports(ports)
            return ports, sockets
        except RuntimeError:
            continue
    raise RuntimeError('No free port block in 21000-29999.')


def occupied_assignments():
    # Docker labels make allocations visible across Unix users and state directories.
    reserved = set()
    ids = docker('ps', '-aq', '--filter', f'label={PREFIX}managed=1').split()
    if ids:
        for container in inspect_objects('container', ids):
            value = (container['Config'].get('Labels') or {}).get(PREFIX + 'ports', '')
            reserved.update(int(port) for port in value.split(',') if port.isdigit())
    volume_ids = docker('volume', 'ls', '-q', '--filter', f'label={PREFIX}managed=1').split()
    if volume_ids:
        for volume in inspect_objects('volume', volume_ids):
            value = (volume.get('Labels') or {}).get(PREFIX + 'ports', '')
            reserved.update(int(port) for port in value.split(',') if port.isdigit())
    return reserved


def reserve_assignment(record):
    name = record['project'] + '-allocation'
    result = subprocess.run(['docker', 'volume', 'inspect', name], capture_output=True, text=True)
    expected = labels(record, 'allocation')
    expected[PREFIX + 'ports'] = ','.join(str(port) for port in record['ports'].values())
    if result.returncode == 0:
        existing = json.loads(result.stdout)[0].get('Labels') or {}
        if any(existing.get(key) != value for key, value in expected.items()):
            raise RuntimeError('Port allocation volume has conflicting ownership or assignment.')
        return
    args = ['volume', 'create']
    for key, value in expected.items():
        args += ['--label', f'{key}={value}']
    docker(*args, name)


def guest_web_push_environment(record, clock_offset):
    fields = {'public_key': 'VAPID_PUBLIC_KEY', 'private_key': 'VAPID_PRIVATE_KEY',
              'encryption_key': 'ENCRYPTION_KEY', 'subject': 'VAPID_SUBJECT'}
    prefix = 'NOTIFICATION_GUEST_WEB_PUSH_'
    result = {prefix + suffix: '' for suffix in fields.values()}
    result[prefix + 'ENABLED'] = 'false'
    settings = record.get('guest_web_push') or {}
    if not isinstance(settings, dict):
        raise RuntimeError('Instance guest_web_push must be an object.')
    if settings.get('enabled') is not True:
        return result
    if clock_offset:
        raise RuntimeError('STAYFLOW_DEV_CLOCK_OFFSET cannot run with guest Web Push delivery.')
    if any(not isinstance(settings.get(key), str) or not settings[key].strip() for key in fields):
        raise RuntimeError('Enabled instance guest_web_push requires complete private configuration.')
    if not settings['subject'].startswith(('mailto:', 'https:')):
        raise RuntimeError('Instance guest_web_push subject must use mailto: or https:.')
    result.update({prefix + suffix: settings[key] for key, suffix in fields.items()})
    result[prefix + 'ENABLED'] = 'true'
    return result


def private_environment(record):
    """Read the one worktree-local backend env; never export it to Compose or builds."""
    path = Path(record['worktree']) / '.env.dev'
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return ai_environment({})
    except OSError:
        raise RuntimeError('Cannot open private dev env; require a regular file with mode 0600 and no symlink.') from None
    # Validate the opened inode, not a path that could be swapped before reading.
    try:
        info = os.fstat(descriptor)
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or stat.S_IMODE(info.st_mode) != 0o600 or info.st_nlink != 1):
            raise RuntimeError('Private dev env must be owned by this user with mode 0600 and no symlink or hard link.')
        # The checked-in template is the schema, including commented optional fields.
        template = Path(__file__).resolve().parents[4] / '.env.example'
        names = set(re.findall(r'^(?:# )?([A-Z][A-Z0-9_]*)=', template.read_text(), re.MULTILINE))
        result = {}
        with os.fdopen(descriptor, encoding="utf-8", closefd=False) as source:
            for line in source:
                line = line.strip()
                if not line or line.startswith('#'):
                    continue
                key, separator, value = line.partition('=')
                if not separator or key not in names or key in result:
                    raise RuntimeError('Unsupported or duplicate field in private dev env.')
                value = value.strip()
                if value.startswith(('"', "'")):
                    if len(value) < 2 or value[-1] != value[0]:
                        raise RuntimeError('Unclosed quote in private dev env.')
                    value = value[1:-1]
                result[key] = value
    except UnicodeError:
        raise RuntimeError("Private dev env must use UTF-8 text.") from None
    finally:
        os.close(descriptor)
    result.update(ai_environment(result))
    return result


def ai_environment(values):
    """Project only explicit private AI settings; never inherit a shared provider key."""
    names = {'OPENROUTER_API_KEY', 'OPENROUTER_BASE_URL', 'CHATBOT_ENABLED', 'CHATBOT_MODEL',
             'CHATBOT_ENCRYPTION_KEY', 'CHATBOT_MONTHLY_TOKEN_LIMIT', 'PMS_AUTOMATION_ENABLED',
             'PMS_AUTOMATION_DESCRIPTION_MODEL', 'PMS_AUTOMATION_JEV_MODEL'}
    result = {'CHATBOT_ENABLED': 'false', 'PMS_AUTOMATION_ENABLED': 'false',
              'OPENROUTER_API_KEY': '', 'OPENROUTER_BASE_URL': 'https://openrouter.ai/api/v1',
              'CHATBOT_ENCRYPTION_KEY': ''}
    result.update({key: value for key, value in values.items() if key in names})
    if any(result[key] not in ('true', 'false') for key in ('CHATBOT_ENABLED', 'PMS_AUTOMATION_ENABLED')):
        raise RuntimeError('Private AI feature flags must be true or false.')
    if any(result.get(key) == 'true' for key in ('CHATBOT_ENABLED', 'PMS_AUTOMATION_ENABLED')) and not result.get('OPENROUTER_API_KEY', '').strip():
        raise RuntimeError('Enabled AI features need an OpenRouter key.')
    if result['CHATBOT_ENABLED'] == 'true' and not result.get('CHATBOT_ENCRYPTION_KEY', '').strip():
        raise RuntimeError('Enabled chatbot needs an encryption key.')
    return result


def idle_minutes():
    """Minutes without traffic before the heavy containers sleep; None keeps the template's default, 0 never sleeps."""
    value = os.environ.get('STAYFLOW_DEV_IDLE_MINUTES', '').strip()
    if value and not re.fullmatch(r'[0-9]{1,6}', value):
        raise RuntimeError('STAYFLOW_DEV_IDLE_MINUTES must be a whole number of minutes, 0 or more (0 never sleeps).')
    return str(int(value)) if value else None


def generated_config(base, record, clock_offset=''):
    config = copy.deepcopy(base)
    project = record['project']
    ports = record['ports']
    services = config['services']
    original = services['nginx']['environment']
    host = original['DEV_API_HOST']
    # The existing TLS certificate/hostname remains valid; each instance varies ports.
    bind = next(p['host_ip'] for p in services['nginx']['ports'] if p['target'] == 443)
    common = labels(record)
    common[PREFIX + 'ports'] = ','.join(str(value) for value in ports.values())
    urls = {key: f'https://{host}:{ports[key]}' for key in ['api', 'guest', 'console']}
    urls['website'] = urls['console'] + '/landing-page'
    urls['livekit'] = f'wss://{host}:{ports["livekit"]}'
    urls['mailpit'] = f'http://{host}:{ports["mail"]}'
    record['urls'] = urls
    record['bind_address'] = bind
    config['name'] = project
    config.pop('networks', None)
    config['networks'] = {'default': {'name': project + '-network', 'labels': common}}
    for key, value in config.get('volumes', {}).items():
        value.clear()
        value.update(name=project + '-' + key, labels=common)
    for name, service in services.items():
        service.pop('container_name', None)
        service['networks'] = {'default': None}
        service['labels'] = {**service.get('labels', {}), **common}
        service.pop('ports', None)
        if name in BUILT_SERVICES:
            service['image'] = f'{project}-{name}:dev'
            service['build']['labels'] = {**service['build'].get('labels', {}), **common}
    def publish(service, key, target, address=bind, protocol='tcp'):
        services[service].setdefault('ports', []).append({
            'target': target, 'published': str(ports[key]), 'host_ip': address, 'protocol': protocol,
        })
    publish('postgres', 'postgres', 5432, '127.0.0.1')
    # The host's backend port enters through nginx too, so a request from the host wakes a sleeping instance.
    publish('nginx', 'backend', 8080, '127.0.0.1')
    publish('mailpit', 'mail', 8025)
    for key, target in [('api', 443), ('guest', 445), ('console', 446), ('livekit', 444)]:
        publish('nginx', key, target)
    publish('livekit', 'rtc_tcp', ports['rtc_tcp'])
    publish('livekit', 'rtc_udp', ports['rtc_udp'], protocol='udp')
    # The waker may stop and start only containers carrying these labels (this instance), never another instance's.
    waker = services['waker']['environment']
    waker['WAKER_SCOPE_LABELS'] = ','.join(f'{PREFIX}{key}={common[PREFIX + key]}' for key in ['managed', 'uid', 'project'])
    waker['WAKER_IDLE_MINUTES'] = idle_minutes() or waker['WAKER_IDLE_MINUTES']
    credentials = record['secrets']
    services['postgres']['environment']['POSTGRES_PASSWORD'] = credentials['db']
    services['seed']['environment']['PGPASSWORD'] = credentials['db']
    backend = services['backend']['environment']
    # Worktree overrides precede generated credentials and provider/clock guards.
    backend.update(private_environment(record))
    backend.update(SPRING_DATASOURCE_PASSWORD=credentials['db'],
                   AUTHENTICATION_ACCESS_KEY=credentials['auth'],
                   RESERVATION_GUEST_ACCESS_KEY=credentials['guest'],
                   GUEST_DATA_PROTECTION_KEY_ID=credentials['guest_data_id'],
                   GUEST_DATA_PROTECTION_KEY=credentials['guest_data'],
                   GUEST_IDENTITY_HASH_KEY=credentials['guest_hash'],
                   GUEST_DATA_PROTECTION_RETIRED_KEYS='',
                   AUTHENTICATION_SECRET_PEPPER=credentials['pepper'],
                   RESERVATION_GUEST_APP_URL=urls['guest'], SUPPORT_CONSOLE_URL=urls['console'], SUPPORT_ADMIN_CONSOLE_URL=urls['console'],
                   SUPPORT_MAIL_LOGO_URL=urls['api'] + '/api/support/mail/stayflow-logo.png',
                   AUTHENTICATION_MAIL_LOGO_URL=urls['api'] + '/api/authentication/mail/stayflow-logo.png',
                   STAYFLOW_WEBSITE_URL=urls['website'] + '/',
                   LIVEKIT_URL=urls['livekit'], LIVEKIT_INTERNAL_URL='http://livekit:7880',
                   LIVEKIT_API_KEY=credentials['voice_key'], LIVEKIT_API_SECRET=credentials['voice_secret'])
    backend.update(guest_web_push_environment(record, clock_offset))
    # Push and DiFlow are independent opt-ins; the older flag still enables both.
    both = os.environ.get('STAYFLOW_DEV_EXTERNAL_PROVIDERS') == '1'
    if not both and os.environ.get('STAYFLOW_DEV_APNS') != '1':
        backend.update(APPLE_PTT_ENABLED='false', APPLE_PTT_PRIVATE_KEY_BASE64='')
    if not both and os.environ.get('STAYFLOW_DEV_FCM') != '1':
        backend.update(FCM_ENABLED='false', FCM_CREDENTIALS_JSON='')
    if not both and os.environ.get('STAYFLOW_DEV_DIFLOW') != '1':
        backend.update(DIFLOW_ENABLED='false', DIFLOW_ACCESS_TOKEN='', DIFLOW_BOTTLENECK_ALERT_TOKEN='')
    # This command pins development; the backend also accepts staging offsets. The offset always comes from this command,
    # never from the shared env file, and it never runs with push or DiFlow delivery (the backend refuses that too).
    if clock_offset and (both or os.environ.get('STAYFLOW_DEV_FCM') == '1' or os.environ.get('STAYFLOW_DEV_DIFLOW') == '1' or os.environ.get('STAYFLOW_DEV_APNS') == '1'):
        raise RuntimeError('STAYFLOW_DEV_CLOCK_OFFSET cannot run with push or DiFlow delivery.')
    # The dev gateway has no admin network, so Admin is reachable like every other role; the backend allows this only outside production.
    backend.update(STAYFLOW_DEPLOYMENT_ENVIRONMENT='development', STAYFLOW_DEV_CLOCK_OFFSET=clock_offset, ADMIN_NETWORK_ENFORCED='false')
    voice = {'port': 7880, 'bind_addresses': ['0.0.0.0'],
             'rtc': {'tcp_port': ports['rtc_tcp'], 'udp_port': ports['rtc_udp'],
                     'node_ip': bind, 'use_external_ip': False},
             'keys': {credentials['voice_key']: credentials['voice_secret']},
             'webhook': {'api_key': credentials['voice_key'],
                         'urls': ['http://backend:8080/api/communication/livekit/webhook']}}
    services['livekit']['environment']['LIVEKIT_CONFIG'] = json.dumps(voice)
    services['pwa']['environment']['PORT'] = '3000'
    services['pwa']['build']['args']['PWA_API_BASE_URL'] = 'http://backend:8080'
    services['console']['build']['args']['CONSOLE_API_BASE_URL'] = 'http://backend:8080'
    original.update(DEV_BACKEND_UPSTREAM_URL='http://backend:8080',
                    DEV_LIVEKIT_UPSTREAM_URL='http://livekit:7880',
                    PWA_UPSTREAM_URL='http://pwa:3000', CONSOLE_UPSTREAM_URL='http://console:3000')
    services['nginx']['environment'] = original
    return config


def new_secrets():
    return {'guest_data_id': 'instance-v1', **{
        key: base64.b64encode(secrets.token_bytes(32)).decode() for key in
        ['db', 'auth', 'guest', 'pepper', 'voice_key', 'voice_secret', 'guest_data', 'guest_hash']}}


def save_config(store, config):
    # Compose interpolates $ even inside resolved JSON strings. Escape literals once.
    def escape(value):
        if isinstance(value, str):
            return value.replace('$', '$$')
        if isinstance(value, list):
            return [escape(item) for item in value]
        if isinstance(value, dict):
            return {key: escape(item) for key, item in value.items()}
        return value
    atomic_json(store.directory / 'compose.json', escape(config))


def compose_command(store, args):
    # Use stored absolute build/bind paths, so lifecycle still works after cwd changes.
    environment = os.environ.copy()
    for key in list(environment):
        if key.startswith('COMPOSE_'):
            environment.pop(key)
    return subprocess.run(['docker', 'compose', '-p', store.project,
                           '-f', str(store.directory / 'compose.json'), *args], env=environment).returncode
