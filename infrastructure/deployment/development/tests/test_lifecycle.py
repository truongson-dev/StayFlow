from datetime import date, timedelta
import json
import os
from pathlib import Path
import socket
import sys
import tempfile
import unittest
from unittest.mock import patch

DEV = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(DEV), str(DEV / 'lib')]
import lifecycle
import state
import compose
import snapshot


def template():
    services = {name: {'environment': {}, 'labels': {}, 'networks': {'default': None}} for name in
                ['postgres', 'backend', 'seed', 'mailpit', 'livekit', 'pwa', 'console', 'nginx', 'waker']}
    for name in compose.BUILT_SERVICES:
        services[name].update(image='shared-' + name, build={'context': '/work', 'args': {}})
    services['nginx']['environment'] = {'DEV_API_HOST': 'dev.example.test'}
    services['nginx']['ports'] = [{'target': 443, 'host_ip': '127.0.0.1'}]
    services['waker']['environment'] = {'WAKER_IDLE_MINUTES': '30'}
    services['postgres']['environment']['POSTGRES_PASSWORD'] = 'shared'
    return {'name': 'stayflow-dev', 'services': services,
            'volumes': {key: {'name': 'shared-' + key, 'external': True} for key in ['postgres-data', 'mail-data', 'backend-storage', 'activity-log']}}


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'STAYFLOW_DEV_STATE_DIR': self.tmp.name})
        self.env.start()
        self.store = state.Store('sample', Path('/work/sample'))
        self.source = patch('state.source_info', return_value={'branch': 'feature', 'commit': 'abc'})
        self.source.start()

    def tearDown(self):
        self.source.stop()
        self.env.stop()
        self.tmp.cleanup()

    def record(self):
        record = self.store.create()
        record.update(ports={key: 22000+i for i,key in enumerate(compose.PORT_KEYS)}, secrets=compose.new_secrets())
        return record

    def test_guest_web_push_is_instance_scoped_and_clears_shared_keys(self):
        base = template()
        prefix = 'NOTIFICATION_GUEST_WEB_PUSH_'
        base['services']['backend']['environment'].update({prefix + 'ENABLED': 'true', prefix + 'VAPID_PRIVATE_KEY': 'shared'})
        backend = compose.generated_config(base, self.record())['services']['backend']['environment']
        self.assertEqual(backend[prefix + 'ENABLED'], 'false')
        self.assertEqual(backend[prefix + 'VAPID_PRIVATE_KEY'], '')
        record = self.record()
        record['guest_web_push'] = dict(enabled=True, public_key='public', private_key='private',
                                        encryption_key='encryption', subject='mailto:dev@example.test', unrelated='ignored')
        backend = compose.generated_config(base, record)['services']['backend']['environment']
        self.assertEqual(backend[prefix + 'ENABLED'], 'true')
        self.assertEqual(backend[prefix + 'VAPID_PRIVATE_KEY'], 'private')
        self.assertNotIn(prefix + 'UNRELATED', backend)
        with self.assertRaisesRegex(RuntimeError, 'clock|CLOCK'):
            compose.generated_config(base, record, '-P1D')

    def test_guest_web_push_incomplete_configuration_fails_without_values(self):
        record = self.record()
        record['guest_web_push'] = dict(enabled=True, private_key='private-secret')
        with self.assertRaisesRegex(RuntimeError, 'complete private configuration') as error:
            compose.generated_config(template(), record)
        self.assertNotIn('private-secret', str(error.exception))

    def test_the_waker_is_scoped_to_this_instance_only(self):
        record = self.record()
        waker = compose.generated_config(template(), record)['services']['waker']['environment']
        scope = dict(item.split('=', 1) for item in waker['WAKER_SCOPE_LABELS'].split(','))
        self.assertEqual(scope, {state.PREFIX + 'managed': '1', state.PREFIX + 'uid': str(os.getuid()),
                                 state.PREFIX + 'project': record['project']})

    def test_idle_minutes_default_override_and_refusal(self):
        def minutes(value):
            with patch.dict(os.environ, {} if value is None else {'STAYFLOW_DEV_IDLE_MINUTES': value}):
                return compose.generated_config(template(), self.record())['services']['waker']['environment']['WAKER_IDLE_MINUTES']
        self.assertEqual(minutes(None), '30')
        self.assertEqual(minutes('5'), '5')
        self.assertEqual(minutes(' 007 '), '7')
        self.assertEqual(minutes('0'), '0')
        for bad in ['-1', '1.5', 'abc', '1e3', '9999999', '5 5']:
            with self.assertRaisesRegex(RuntimeError, 'STAYFLOW_DEV_IDLE_MINUTES'):
                minutes(bad)

    def test_the_backend_port_on_the_host_is_published_by_nginx_so_it_can_wake(self):
        base = template()
        base['services']['backend']['ports'] = [{'target': 8080}]
        services = compose.generated_config(base, self.record())['services']
        self.assertNotIn('ports', services['backend'])
        published = {(p['target'], p['published']) for p in services['nginx']['ports'] if p['host_ip'] == '127.0.0.1'}
        self.assertIn((8080, str(22000 + compose.PORT_KEYS.index('backend'))), published)

    def test_the_activity_volume_is_instance_scoped(self):
        config = compose.generated_config(template(), self.record())
        self.assertEqual(config['volumes']['activity-log']['name'], config['name'] + '-activity-log')
        self.assertEqual(config['volumes']['activity-log']['labels'][state.PREFIX + 'managed'], '1')

    def test_slug_validation(self):
        for value in ['', '../x', 'Bad', 'a b', 'x;rm', 'a'*41]:
            with self.assertRaises(RuntimeError):
                state.project_name(value)

    def test_tcp_time_wait_does_not_block_restart(self):
        with socket.socket() as server:
            server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            server.bind(('127.0.0.1', 0))
            port = server.getsockname()[1]
            server.listen(1)
            with socket.create_connection(('127.0.0.1', port), timeout=2) as client:
                accepted, _ = server.accept()
                # Server closes first, leaving its port in TIME_WAIT after the peer closes.
                accepted.close()
                self.assertEqual(client.recv(1), b'')
        reserved = compose.reserve_ports({'backend': port})
        for sock in reserved:
            sock.close()

    def test_real_tcp_listener_is_busy_even_with_address_reuse(self):
        with socket.socket() as server:
            server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            server.bind(('127.0.0.1', 0))
            server.listen(1)
            with self.assertRaisesRegex(RuntimeError, 'port is busy'):
                compose.reserve_ports({'backend': server.getsockname()[1]})

    def test_uid_scopes_names(self):
        current = state.project_name('sample')
        with patch('state.UID', '99999'):
            self.assertNotEqual(current, state.project_name('sample'))

    def test_default_worktrees_differ(self):
        self.assertNotEqual(state.default_instance('/work/a'), state.default_instance('/work/b'))

    def test_same_name_other_worktree_rejected(self):
        self.store.create()
        with self.assertRaisesRegex(RuntimeError, 'another worktree'):
            state.Store('sample', '/work/another').create()

    def test_private_record_and_stable_secret(self):
        record = self.record()
        self.store.save(record)
        self.assertEqual(self.store.path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.store.directory.stat().st_mode & 0o777, 0o700)
        self.assertEqual(record['secrets'], self.store.create()['secrets'])

    def test_destroying_blocks_registration(self):
        record = self.record(); record['status'] = 'destroying'; self.store.save(record)
        with self.assertRaisesRegex(RuntimeError, 'destroyed'):
            self.store.create()

    def test_isolated_config_and_urls(self):
        record = self.record(); config = compose.generated_config(template(), record)
        for volume in config['volumes'].values():
            self.assertTrue(volume['name'].startswith(record['project']))
            self.assertNotIn('external', volume)
        for app in compose.BUILT_SERVICES:
            self.assertEqual(config['services'][app]['image'], record['project']+'-'+app+':dev')
            self.assertEqual(config['services'][app]['build']['labels'][state.PREFIX+'uid'], state.UID)
        for service in config['services'].values():
            self.assertEqual(service['labels'][state.PREFIX+'project'], record['project'])
        self.assertNotIn('website', config['services'])
        self.assertEqual(record['urls']['website'], record['urls']['console'] + '/landing-page')
        self.assertEqual(config['services']['backend']['environment']['RESERVATION_GUEST_APP_URL'], record['urls']['guest'])
        self.assertEqual(config['services']['backend']['environment']['SUPPORT_CONSOLE_URL'], record['urls']['console'])
        self.assertEqual(config['services']['backend']['environment']['SUPPORT_ADMIN_CONSOLE_URL'], record['urls']['console'])
        self.assertEqual(config['services']['backend']['environment']['ADMIN_NETWORK_ENFORCED'], 'false')
        self.assertEqual(config['services']['backend']['environment']['SUPPORT_MAIL_LOGO_URL'],
                         record['urls']['api'] + '/api/support/mail/stayflow-logo.png')
        self.assertEqual(config['services']['backend']['environment']['AUTHENTICATION_MAIL_LOGO_URL'],
                         record['urls']['api'] + '/api/authentication/mail/stayflow-logo.png')
        self.assertEqual(config['services']['backend']['environment']['STAYFLOW_WEBSITE_URL'], record['urls']['website'] + '/')
        self.assertEqual(config['services']['pwa']['build']['args']['PWA_API_BASE_URL'], 'http://backend:8080')
        self.assertEqual(config['services']['seed']['environment']['PGPASSWORD'], record['secrets']['db'])
        self.assertEqual(config['services']['nginx']['environment']['PWA_UPSTREAM_URL'], 'http://pwa:3000')

    def test_rtc_advertises_same_ports_as_docker(self):
        record = self.record(); config = compose.generated_config(template(), record)
        voice = config['services']['livekit']
        rtc = json.loads(voice['environment']['LIVEKIT_CONFIG'])['rtc']
        self.assertEqual(rtc['tcp_port'], record['ports']['rtc_tcp'])
        self.assertEqual(rtc['udp_port'], record['ports']['rtc_udp'])
        for mapping in voice['ports']:
            self.assertEqual(mapping['target'], int(mapping['published']))

    def test_guest_identity_keys_are_private_to_instance(self):
        import base64
        record = self.record()
        backend = compose.generated_config(template(), record)['services']['backend']['environment']
        self.assertEqual(backend['GUEST_DATA_PROTECTION_KEY_ID'], 'instance-v1')
        for name, key in [('GUEST_DATA_PROTECTION_KEY', 'guest_data'), ('GUEST_IDENTITY_HASH_KEY', 'guest_hash')]:
            self.assertEqual(backend[name], record['secrets'][key])
            self.assertEqual(len(base64.b64decode(backend[name])), 32)
            self.assertNotEqual(record['secrets'][key], compose.new_secrets()[key])
        self.assertEqual(backend['GUEST_DATA_PROTECTION_RETIRED_KEYS'], '')

    def test_existing_instance_receives_missing_guest_keys_without_rotating_other_keys(self):
        record = self.record()
        for key in ['guest_data', 'guest_hash', 'guest_data_id']:
            record['secrets'].pop(key)
        original = dict(record['secrets'])
        self.store.save(record)
        with patch('lifecycle.resolve_base', return_value=template()), patch('lifecycle.occupied_assignments', return_value=set()):
            updated, _ = lifecycle.make_plan(self.store, check_ports=False)
            again, _ = lifecycle.make_plan(self.store, check_ports=False)
        self.assertEqual({key: updated['secrets'][key] for key in original}, original)
        self.assertTrue(updated['secrets']['guest_data'])
        self.assertEqual(updated['secrets'], again['secrets'])

    def test_shared_provider_delivery_disabled_by_default(self):
        with patch.dict(os.environ, {'STAYFLOW_DEV_EXTERNAL_PROVIDERS': '', 'STAYFLOW_DEV_FCM': '', 'STAYFLOW_DEV_DIFLOW': ''}):
            backend = compose.generated_config(template(), self.record())['services']['backend']['environment']
        self.assertEqual(backend['DIFLOW_ENABLED'], 'false')
        self.assertEqual(backend['FCM_ENABLED'], 'false')

    def test_push_enabled_without_diflow(self):
        with patch.dict(os.environ, {'STAYFLOW_DEV_EXTERNAL_PROVIDERS': '', 'STAYFLOW_DEV_FCM': '1', 'STAYFLOW_DEV_DIFLOW': ''}):
            backend = compose.generated_config(template(), self.record())['services']['backend']['environment']
        self.assertNotEqual(backend.get('FCM_ENABLED'), 'false')
        self.assertEqual(backend['DIFLOW_ENABLED'], 'false')
        self.assertEqual(backend['DIFLOW_ACCESS_TOKEN'], '')

    def test_backend_is_marked_development_and_runs_at_wall_time_by_default(self):
        with patch.dict(os.environ, {'STAYFLOW_DEV_EXTERNAL_PROVIDERS': '', 'STAYFLOW_DEV_FCM': '', 'STAYFLOW_DEV_DIFLOW': ''}):
            backend = compose.generated_config(template(), self.record())['services']['backend']['environment']
            offset = compose.generated_config(template(), self.record(), '-P3DT2H')['services']['backend']['environment']
        self.assertEqual(backend['STAYFLOW_DEPLOYMENT_ENVIRONMENT'], 'development')
        self.assertEqual(backend['STAYFLOW_DEV_CLOCK_OFFSET'], '')
        self.assertEqual(offset['STAYFLOW_DEV_CLOCK_OFFSET'], '-P3DT2H')

    def test_clock_offset_refused_with_push_or_diflow(self):
        for flags in [{'STAYFLOW_DEV_FCM': '1'}, {'STAYFLOW_DEV_DIFLOW': '1'}, {'STAYFLOW_DEV_EXTERNAL_PROVIDERS': '1'}]:
            with patch.dict(os.environ, flags), self.assertRaisesRegex(RuntimeError, 'push or DiFlow'):
                compose.generated_config(template(), self.record(), '-P1D')

    def test_clock_offset_only_reaches_a_backend_recreate(self):
        for argv in [['up'], ['recreate'], ['recreate', 'backend', 'pwa'], ['rebuild', 'backend'], ['restart', 'backend']]:
            with patch.dict(os.environ, {'STAYFLOW_DEV_CLOCK_OFFSET': '-P1D'}), patch('sys.argv', ['compose.sh', *argv]), \
                    patch('lifecycle.make_plan') as plan, self.assertRaisesRegex(RuntimeError, 'only to: recreate backend'):
                lifecycle.main()
            plan.assert_not_called()
        with patch.dict(os.environ, {'STAYFLOW_DEV_CLOCK_OFFSET': ' -P1D '}), \
                patch('sys.argv', ['compose.sh', '--instance', 'sample', 'recreate', 'backend']), \
                patch('lifecycle.port_lock'), patch('lifecycle.make_plan', side_effect=RuntimeError('planned')) as plan, \
                self.assertRaisesRegex(RuntimeError, 'planned'):
            lifecycle.main()
        self.assertEqual(plan.call_args.args[2], '-P1D')

    def test_clock_offset_is_refused_for_replay_and_snapshot(self):
        for argv in [['replay'], ['snapshot', 'list']]:
            with patch.dict(os.environ, {'STAYFLOW_DEV_CLOCK_OFFSET': '-P1D'}), patch('sys.argv', ['compose.sh', *argv]), \
                    patch('lifecycle.replay_command') as replay, patch('lifecycle.snapshot_command') as take, \
                    self.assertRaisesRegex(RuntimeError, 'only to: recreate backend'):
                lifecycle.main()
            replay.assert_not_called(); take.assert_not_called()

    def test_backend_recreate_carries_only_the_given_offset(self):
        with patch.dict(os.environ, {'STAYFLOW_DEV_CLOCK_OFFSET': '-P9D'}), patch('lifecycle.subprocess.run') as run:
            run.return_value.returncode = 0
            lifecycle.recreate_backend('sample', '-PT3600S')
            self.assertEqual(run.call_args.kwargs['env']['STAYFLOW_DEV_CLOCK_OFFSET'], '-PT3600S')
            self.assertEqual(run.call_args.args[0][-4:], ['--instance', 'sample', 'recreate', 'backend'])
            lifecycle.recreate_backend('sample')
            self.assertNotIn('STAYFLOW_DEV_CLOCK_OFFSET', run.call_args.kwargs['env'])

    def ready(self):
        record = self.record(); record.update(status='ready', worktree='/work/sample', bind_address='127.0.0.1')
        self.store.save(record)

    def test_replay_refuses_a_used_instance_and_a_future_business_date(self):
        self.ready()
        with patch('lifecycle.REPO', Path('/work/sample')), patch('snapshot.operational_rows', return_value=3):
            with self.assertRaisesRegex(RuntimeError, 'freshly seeded'):
                lifecycle.replay_command(self.store, 'sample', ['--business-date', str(date.today() - timedelta(days=2))])
            with self.assertRaisesRegex(RuntimeError, 'not started yet'):
                lifecycle.replay_command(self.store, 'sample', ['--business-date', '2999-01-01'])
            with self.assertRaisesRegex(RuntimeError, 'at most 7 days back'):
                lifecycle.replay_command(self.store, 'sample', ['--business-date', '2020-01-01'])
            with self.assertRaisesRegex(RuntimeError, 'between 2 and 14'):
                lifecycle.replay_command(self.store, 'sample', ['--history-days', '30'])
            with self.assertRaisesRegex(RuntimeError, 'Usage'):
                lifecycle.replay_command(self.store, 'sample', ['--days', '3'])

    def test_replay_refuses_an_instance_someone_signed_in_to(self):
        self.ready()
        with patch('lifecycle.REPO', Path('/work/sample')), patch('snapshot.operational_rows', return_value=0), \
                patch('snapshot.sign_ins', return_value=2), patch('replay.run.replay') as replay, \
                self.assertRaisesRegex(RuntimeError, 'before anyone signs in'):
            lifecycle.replay_command(self.store, 'sample', ['--business-date', str(date.today() - timedelta(days=2))])
        replay.assert_not_called()

    def test_a_missing_instance_names_the_lookup_and_the_existing_ones(self):
        self.ready()
        with patch('lifecycle.REPO', Path('/work/other')):
            message = lifecycle.missing_instance(state.default_instance(Path('/work/other')))
        self.assertIn('default name derived from its path', message)
        self.assertIn('sample\tready\t/work/sample', message)
        self.assertIn('--instance NAME', message)
        with patch('lifecycle.REPO', Path('/work/sample')), patch('sys.argv', ['compose.sh', '--instance', 'absent', 'logs']), \
                self.assertRaisesRegex(RuntimeError, "Instance 'absent' is not running"):
            lifecycle.main()

    def test_snapshot_names_stay_inside_the_instance(self):
        self.ready()
        with patch('lifecycle.REPO', Path('/work/sample')):
            for take in ['../x', 'Take', '', 'a/b']:
                with self.assertRaisesRegex(RuntimeError, 'take name'):
                    lifecycle.snapshot_command(self.store, 'sample', ['save', take])
            with self.assertRaisesRegex(RuntimeError, 'not found'):
                lifecycle.snapshot_command(self.store, 'sample', ['restore', 'missing'])
        self.assertEqual(snapshot.directory(self.store, 'day-1').parent, self.store.directory / 'snapshots')

    def test_config_is_not_mutated(self):
        base = template(); original = json.dumps(base, sort_keys=True)
        compose.generated_config(base, self.record())
        self.assertEqual(json.dumps(base, sort_keys=True), original)

    def test_shell_dollars_escaped_exactly_once(self):
        self.store.create()
        compose.save_config(self.store, {'cmd': 'echo "$POSTGRES_USER" $(true)', 'secret': 'a$$b'})
        saved = json.loads((self.store.directory/'compose.json').read_text())
        self.assertEqual(saved['cmd'], 'echo "$$POSTGRES_USER" $$(true)')
        self.assertEqual(saved['secret'], 'a$$$$b')

    def test_busy_tcp_and_udp_rejected(self):
        for kind, key in [(socket.SOCK_STREAM, 'backend'), (socket.SOCK_DGRAM, 'rtc_udp')]:
            with socket.socket(socket.AF_INET, kind) as occupied:
                occupied.bind(('0.0.0.0', 0))
                with self.assertRaisesRegex(RuntimeError, 'busy'):
                    compose.reserve_ports({key: occupied.getsockname()[1]})

    def test_allocation_skips_registered_block(self):
        with patch('compose.reserve_ports', return_value=[]):
            ports, _ = compose.allocate_ports({21000})
        self.assertEqual(ports['postgres'], 21016)

    def test_stale_pid_identity_not_alive(self):
        actual = state.process_identity(os.getpid())
        self.assertTrue(state.alive(actual))
        self.assertFalse(state.alive({**actual, 'start': '-1'}))

    def test_resource_query_filters_owner_and_environment(self):
        with patch('lifecycle.docker', return_value='') as call:
            lifecycle.resource_ids('container', self.store.project)
        args = call.call_args.args
        for suffix in ['managed=1', 'product=stayflow', 'environment=development', 'uid='+state.UID, 'project='+self.store.project]:
            self.assertIn('label='+state.PREFIX+suffix, args)

    def test_outside_volume_consumer_blocks_before_removal(self):
        with patch('lifecycle.instance_resources', return_value={'container':['ours'], 'volume':['v'], 'network':[]}), patch('lifecycle.docker', return_value='outside\n') as call:
            with self.assertRaisesRegex(RuntimeError, 'outside consumer'):
                lifecycle.destroy(self.store)
            self.assertEqual(call.call_args.args[:3], ('ps','-aq','--filter'))

    def test_list_does_not_print_secrets(self):
        record = self.record(); self.store.save(record)
        with patch('lifecycle.resource_ids', return_value=[]), patch('builtins.print') as output:
            lifecycle.list_instances(json_output=True)
        data = json.loads(output.call_args.args[0])
        self.assertNotIn('secrets', data[0])
        self.assertEqual(data[0]['instance'], 'sample')


if __name__ == '__main__':
    unittest.main()
