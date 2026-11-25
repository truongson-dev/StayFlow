import base64
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import sys
import subprocess
import tempfile
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import core
import run as delivery
import publish
import build
import release_notice


def release(app='android', version='0.1.9', number='13', fingerprint='source'):
    return dict(app=app, version=version, build=number, key=version+'-'+number, fingerprint=fingerprint)


class PolicyTests(unittest.TestCase):
    def test_first_delivery(self):
        self.assertEqual(core.decision(release(), None), 'deliver')

    def test_duplicate_is_noop(self):
        self.assertEqual(core.decision(release(), release()), 'already-uploaded')

    def test_same_identity_changed_source_fails(self):
        with self.assertRaisesRegex(ValueError, 'Runtime changed'):
            core.decision(release(fingerprint='changed'), release())

    def test_native_build_must_increase_even_new_version(self):
        with self.assertRaisesRegex(ValueError, 'must increase'):
            core.decision(release(version='0.2.0'), release())

    def test_new_build_same_marketing_version(self):
        self.assertEqual(core.decision(release(number='14'), release()), 'deliver')

    def test_android_version_code_is_the_ci_run_number(self):
        for run in ('1', '1832', '2100000000'):
            self.assertEqual(core.android_version_code(run), run)
        for run in ('', '0', '01', '-1', '1.5', ' 7', '2100000001', '12345678901', 'x', None, 1832):
            with self.subTest(run=run), self.assertRaisesRegex(ValueError, 'run number'):
                core.android_version_code(run)

    def test_identity_takes_the_android_build_from_the_caller_and_the_other_apps_from_source(self):
        root = Path(__file__).resolve().parents[4]
        current = core.identity('android', root, build='3300')
        self.assertEqual((current['version'], current['build'], current['key']), ('0.1.17', '3300', '0.1.17-3300'))
        with self.assertRaisesRegex(ValueError, 'run number'):
            core.identity('android', root)  # app.json's versionCode is only a local development default
        self.assertEqual(core.identity('ios', root)['build'], json.loads((root / 'frontend/app/mobile/app.json').read_text())['expo']['ios']['buildNumber'])
        self.assertEqual(core.identity('extension', root)['build'], '0.1.17')

    def test_every_ipa_answers_export_compliance(self):
        # App Store review refuses a build without the encryption answer; the IPA carries it, not a hand edit in Connect.
        root = Path(__file__).resolve().parents[4]
        ios = json.loads((root / 'frontend/app/mobile/app.json').read_text())['expo']['ios']
        self.assertIs(ios['config']['usesNonExemptEncryption'], False)

    def test_every_android_build_has_its_own_key_so_the_same_content_cannot_reach_play_twice(self):
        previous = release(version='0.1.12', number='3300', fingerprint='one')
        self.assertEqual(core.decision(release(version='0.1.12', number='3301', fingerprint='two'), previous), 'deliver')
        with self.assertRaisesRegex(ValueError, 'must increase'):
            core.decision(release(version='0.1.12', number='3299', fingerprint='one'), previous)
        # iOS keeps the guard: same version and build with other content is refused.
        with self.assertRaisesRegex(ValueError, 'without a new app version/build'):
            core.decision(release(app='ios', number='12', fingerprint='two'), release(app='ios', number='12', fingerprint='one'))

    def test_downgrade_rejected(self):
        with self.assertRaisesRegex(ValueError, 'downgrade'):
            core.decision(release(version='0.1.8', number='14'), release())

    def test_cross_app_receipt_rejected(self):
        with self.assertRaisesRegex(ValueError, 'mismatch'):
            core.decision(release(app='ios'), release())

    def test_unsafe_artifact_names(self):
        with self.assertRaises(ValueError):
            core.Ledger(Mock(), 'owner', 'android').path('1', '../secret')

    def test_immutable_collision(self):
        api = Mock(); api.request.return_value = b'old'
        with self.assertRaisesRegex(ValueError, 'collision'):
            core.Ledger(api, 'owner', 'android').put('1', 'file', b'new')
        self.assertEqual(api.request.call_count, 1)

    def test_readback_required(self):
        api = Mock(); api.request.side_effect = [None, b'', b'bad']
        with self.assertRaisesRegex(ValueError, 'readback'):
            core.Ledger(api, 'owner', 'android').put('1', 'file', b'new')

    def test_no_keys_disables_all_including_mac(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)/'output'
            with patch.dict(os.environ, {'GITHUB_REF':'refs/heads/main','GITHUB_OUTPUT':str(output)}, clear=True), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(delivery.plan(), dict(extension='false',android='false',ios='false'))

    def test_only_explicit_true_enables(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch.dict(os.environ, {'GITHUB_REF':'refs/heads/main','GITHUB_OUTPUT':str(Path(folder)/'output'),
                    'DISTRIBUTION_ANDROID_ENABLED':'true','DISTRIBUTION_IOS_ENABLED':'TRUE'}, clear=True), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(delivery.plan()['android'], 'true')

    def test_manual_dispatch_non_main_rejected(self):
        with patch.dict(os.environ, {'GITHUB_REF':'refs/heads/develop'}, clear=True):
            with self.assertRaisesRegex(ValueError, 'main'):
                delivery.plan()

    def test_corrupt_cache_never_rebuilds(self):
        ledger = Mock(); ledger.read.return_value = b'bad'
        with tempfile.TemporaryDirectory() as folder, self.assertRaisesRegex(ValueError, 'corrupt'):
            delivery.restore(ledger, {'key':'1','files':{'android.aab':hashlib.sha256(b'good').hexdigest()}}, Path(folder))

    def test_private_credentials_permissions(self):
        with tempfile.TemporaryDirectory() as folder:
            path = build.private_file(Path(folder), 'key', 'secret', encoded=False)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)


class IosFingerprintTests(unittest.TestCase):
    """The iOS release covers its store release note (lib/release_notes.py holds the note itself)."""
    def test_the_ios_fingerprint_covers_the_note_of_that_version_and_no_other_app_does(self):
        with patch.object(core,'git',return_value='') as git:
            core.source_fingerprint('ios','0.1.13')
            core.source_fingerprint('android','0.1.13')
            core.source_fingerprint('extension')
        ios,android,extension=(call.args for call in git.call_args_list)
        self.assertIn('infrastructure/deployment/distribution/release-notes/0.1.13.txt',ios)
        self.assertNotIn('infrastructure/deployment/distribution/release-notes/0.1.13.txt',android+extension)
        with self.assertRaises(ValueError): core.source_fingerprint('ios')

    def test_a_different_note_is_a_different_ios_release(self):
        rows={'a':'100644 blob '+'1'*40+'\tdeployment/distribution/release-notes/0.1.13.txt',
              'b':'100644 blob '+'2'*40+'\tdeployment/distribution/release-notes/0.1.13.txt'}
        prints=[]
        for key in rows:
            with patch.object(core,'git',return_value=rows[key]):
                prints.append(core.source_fingerprint('ios','0.1.13'))
        self.assertNotEqual(*prints)


class GateTests(unittest.TestCase):
    SHA = 'a'*40
    def setUp(self):
        patcher = patch.object(core, 'git', return_value='tree')
        self.git = patcher.start()
        self.addCleanup(patcher.stop)

    def statuses(self, frontend='success'):
        return [
            {'context':'CI Backend / Backend merge gate (pull_request)','status':'success'},
            {'context':'CI Frontend / Frontend merge gate (pull_request)','status':frontend},
            {'context':'CI Frontend / Frontend merge gate (push)','status':'skipped','target_url':''}]

    def test_exact_tree_green(self):
        api=Mock(); api.json.side_effect=[{'commit':{'tree':{'sha':'tree'}},'parents':[]}, self.statuses(), []]
        self.assertEqual(core.verify_gate(api,'owner/repo',self.SHA),self.SHA)

    def test_failed_gate_rejected(self):
        api=Mock(); api.json.side_effect=[{'commit':{'tree':{'sha':'tree'}},'parents':[]}, self.statuses('failure'), []]
        with self.assertRaisesRegex(ValueError,'No successful'):
            core.verify_gate(api,'owner/repo',self.SHA)

    def test_parent_only_reused_for_identical_tree(self):
        api=Mock(); parent='b'*40
        api.json.side_effect=[{'commit':{'tree':{'sha':'tree'}},'parents':[{'sha':parent}]},
                             [],self.statuses(), []]
        self.assertEqual(core.verify_gate(api,'owner/repo',self.SHA),parent)

    def test_different_parent_tree_rejected(self):
        self.git.side_effect = ['tree', 'other']
        api=Mock(); api.json.side_effect=[{'commit':{'tree':{'sha':'tree'}},'parents':[{'sha':'b'*40}]},
                                         []]
        with self.assertRaises(ValueError):
            core.verify_gate(api,'owner/repo',self.SHA)


    def test_synthetic_skip_does_not_hide_completed_gate_jobs(self):
        api = Mock()
        rows = [{'context': 'CI Backend / Backend merge gate (pull_request)',
                 'status': 'skipped', 'target_url': ''}] + self.statuses()
        api.json.side_effect = [{'commit': {'tree': {'sha': 'tree'}}}, rows, []]
        self.assertEqual(core.verify_gate(api, 'owner/repo', self.SHA), self.SHA)

    def test_new_failure_or_pending_is_not_replaced_by_old_success(self):
        for state in ('failure', 'pending', 'skipped'):
            with self.subTest(state=state):
                api = Mock()
                rows = [{'context': 'CI Backend / Backend merge gate (pull_request)',
                         'status': state, 'target_url': '/actions/runs/2/jobs/3'}] + self.statuses()
                api.json.side_effect = [{'commit': {'tree': {'sha': 'tree'}}}, rows, []]
                with self.assertRaisesRegex(ValueError, 'No successful'):
                    core.verify_gate(api, 'owner/repo', self.SHA)

    def test_gate_history_pagination_preserves_newest_result(self):
        api = Mock()
        rows = [{'context': 'other check', 'status': 'success'}] * 49
        rows += [{'context': 'CI Backend / Backend merge gate (pull_request)', 'status': 'failure'}]
        api.json.side_effect = [{'commit': {'tree': {'sha': 'tree'}}}, rows, self.statuses(), []]
        with self.assertRaisesRegex(ValueError, 'No successful'):
            core.verify_gate(api, 'owner/repo', self.SHA)
        self.assertIn('page=3', api.json.call_args.args[0])


class GitTreeGateTests(unittest.TestCase):
    def test_real_git_tree_reuses_empty_commit_parent_despite_gitea_tree_alias(self):
        with tempfile.TemporaryDirectory() as directory:
            def git(*args):
                return subprocess.check_output(['git', '-C', directory, *args], text=True, stderr=subprocess.DEVNULL).strip()
            git('init')
            git('config', 'user.name', 'Distribution test')
            git('config', 'user.email', 'distribution@example.invalid')
            git('commit', '--allow-empty', '-m', 'Verified source')
            parent = git('rev-parse', 'HEAD')
            git('commit', '--allow-empty', '-m', 'Same source merge')
            sha = git('rev-parse', 'HEAD')
            api = Mock()
            api.json.side_effect = [
                {'commit': {'tree': {'sha': sha}}, 'parents': [{'sha': parent}]},
                [], GateTests().statuses(), []]
            original_git = core.git
            with patch.object(core, 'git', side_effect=lambda *args: original_git('-C', directory, *args)):
                self.assertEqual(core.verify_gate(api, 'owner/repo', sha), parent)


class GiteaTransportTests(unittest.TestCase):
    def test_registry_files_and_rest_listing_use_their_distinct_gitea_routes(self):
        blobs = {}
        seen = []
        prefix = '/gitea/api/packages/owner/generic/stayflow-distribution-android/'
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                seen.append(('GET', self.path))
                if self.path.startswith('/gitea/api/v1/packages/owner?'):
                    body = b'[]'
                elif self.path.startswith(prefix) and self.path in blobs:
                    body = blobs[self.path]
                else:
                    self.send_error(404)
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)

            def do_PUT(self):
                seen.append(('PUT', self.path))
                if not self.path.startswith(prefix):
                    self.send_error(404)
                    return
                blobs[self.path] = self.rfile.read(int(self.headers['Content-Length']))
                self.send_response(201)
                self.end_headers()

        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            api = core.Api(f'http://127.0.0.1:{server.server_port}/gitea/api/v1', 'test-token')
            ledger = core.Ledger(api, 'owner', 'android')
            self.assertIsNone(ledger.previous())
            ledger.put('0.1.10-14', 'android.aab', b'signed-artifact')
            self.assertEqual(ledger.read('0.1.10-14', 'android.aab'), b'signed-artifact')
            self.assertIn(('PUT', prefix + '0.1.10-14/android.aab'), seen)
            self.assertTrue(any(path.startswith('/gitea/api/v1/packages/owner?') for _, path in seen))
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


class StoreTests(unittest.TestCase):
    def test_chrome_upload_draft_never_publish(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {
            'CWS_SERVICE_ACCOUNT_JSON':'{}','CWS_PUBLISHER_ID':'publisher','CWS_EXTENSION_ID':'item'}), \
            patch.object(publish,'google_token',return_value='test'), \
            patch.object(publish,'http',return_value={'uploadState':'SUCCEEDED','crxVersion':'0.1.9'}) as http:
            (Path(folder)/'extension.zip').write_bytes(b'zip')
            self.assertEqual(publish.chrome(Path(folder),release()),'uploaded-draft')
            self.assertTrue(http.call_args.args[0].endswith(':upload'))
            self.assertEqual(http.call_count,1)

    def test_async_chrome_does_not_claim_success(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {
            'CWS_SERVICE_ACCOUNT_JSON':'{}','CWS_PUBLISHER_ID':'publisher','CWS_EXTENSION_ID':'item'}), \
            patch.object(publish,'google_token',return_value='test'), \
            patch.object(publish,'http',return_value={'uploadState':'IN_PROGRESS'}):
            (Path(folder)/'extension.zip').write_bytes(b'zip')
            with self.assertRaisesRegex(RuntimeError,'processing'):
                publish.chrome(Path(folder),release())

    def test_android_explicit_track_and_private_key_cleanup(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON':'{}','PLAY_TRACK':'MVP'}), \
                patch.object(publish,'fastlane_check'), patch.object(publish,'run') as command:
            self.assertEqual(publish.native('android',Path(folder),{**release(),'track':'MVP'}),'uploaded-track')
            args=command.call_args.args[0]
            self.assertIn('track:MVP',args)
            self.assertNotIn('track:internal',args)
            self.assertFalse(Path(next(a.split(':',1)[1] for a in args if a.startswith('json_key:'))).exists())

    def test_android_track_mismatch_blocks_upload(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON':'{}','PLAY_TRACK':'MVP'}), \
                patch.object(publish,'fastlane_check'), patch.object(publish,'run') as command:
            with self.assertRaisesRegex(ValueError,'track does not match'):
                publish.native('android',Path(folder),{**release(),'track':'internal'})
            command.assert_not_called()

    def test_staging_play_upload_targets_internal_with_a_named_completed_release(self):
        env = {'PLAY_SERVICE_ACCOUNT_JSON':'{"client_email":"x"}'}
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, env, clear=True), \
                patch.object(publish,'fastlane_check') as check, patch.object(publish,'run') as command:
            publish.play(Path(folder)/'stayflow-staff.aab','internal','STAGING v0.1.12-rc.1 abcdef0')
            check.assert_called_once()
            args=command.call_args.args[0]
            self.assertEqual(args[:3],['fastlane','run','upload_to_play_store'])
            for wanted in ('track:internal','release_status:completed','package_name:com.diid.stayflow',
                           'version_name:STAGING v0.1.12-rc.1 abcdef0','aab:'+str(Path(folder)/'stayflow-staff.aab')):
                self.assertIn(wanted,args)
            self.assertFalse(any(a.startswith('track:') and a != 'track:internal' for a in args))
            # supply has no release_name option; fastlane refuses the whole upload on an unknown option.
            self.assertFalse(any(a.startswith('release_name:') for a in args))
            # No store listing is touched; the service account file is gone after the call.
            for skipped in ('skip_upload_metadata:true','skip_upload_images:true','skip_upload_screenshots:true','skip_upload_changelogs:true'):
                self.assertIn(skipped,args)
            self.assertFalse(Path(next(a.split(':',1)[1] for a in args if a.startswith('json_key:'))).exists())
            # Production passes no release name.
            publish.play(Path(folder)/'android.aab','production')
            self.assertFalse(any(a.startswith(('release_name:', 'version_name:')) for a in command.call_args.args[0]))

    def test_play_needs_a_safe_track_and_the_service_account_before_any_upload(self):
        with patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON':'{}'}, clear=True), \
                patch.object(publish,'fastlane_check'), patch.object(publish,'run') as command:
            with self.assertRaisesRegex(ValueError,'Invalid Google Play track'):
                publish.play(Path('x.aab'),'internal; rm')
        with patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON':' '}, clear=True), \
                patch.object(publish,'fastlane_check') as check, patch.object(publish,'run') as command:
            with self.assertRaisesRegex(ValueError,'PLAY_SERVICE_ACCOUNT_JSON'):
                publish.play_ready()
            check.assert_called_once()
            command.assert_not_called()

    def test_ios_does_not_claim_processed_or_distribute_externally(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'ASC_KEY_ID':'id','ASC_ISSUER_ID':'issuer','ASC_PRIVATE_KEY':'key'}), \
                patch.object(publish,'fastlane_check'), patch.object(publish,'run') as command:
            self.assertEqual(publish.native('ios',Path(folder),release(app='ios')),'uploaded-processing-pending')
            self.assertIn('distribute_external:false',command.call_args.args[0])
            # Production never waits for Apple processing and sets no "What to Test".
            self.assertIn('skip_waiting_for_build_processing:true',command.call_args.args[0])
            self.assertFalse(any(a.startswith('changelog:') for a in command.call_args.args[0]))

    def test_staging_testflight_label_waits_for_processing_and_stays_internal(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'ASC_KEY_ID':'id','ASC_ISSUER_ID':'issuer','ASC_PRIVATE_KEY':'key'}), \
                patch.object(publish,'fastlane_check'), patch.object(publish,'run') as command:
            publish.testflight(Path(folder)/'stayflow-staff.ipa','STAGING release/v0.1.11 abcdef0 → https://staging.test')
            args=command.call_args.args[0]
            self.assertIn('changelog:STAGING release/v0.1.11 abcdef0 → https://staging.test',args)
            self.assertIn('skip_waiting_for_build_processing:false',args)
            self.assertIn('distribute_external:false',args)
            self.assertIn('app_identifier:com.diid.stayflow',args)
            self.assertFalse(Path(next(a.split(':',1)[1] for a in args if a.startswith('api_key_path:'))).exists())

    def test_testflight_readiness_needs_the_app_store_connect_key(self):
        with patch.dict(os.environ, {'ASC_KEY_ID':'id','ASC_ISSUER_ID':'issuer','ASC_PRIVATE_KEY':''}), \
                patch.object(publish,'fastlane_check') as check, patch.object(publish,'run') as command:
            with self.assertRaisesRegex(ValueError,'ASC_PRIVATE_KEY'):
                publish.testflight_ready()
            check.assert_called_once()
            command.assert_not_called()

    def test_ios_signing_checks_the_app_store_profile_and_always_cleans_up(self):
        import plistlib
        profile={'TeamIdentifier':['MYYWG4APNK'],'UUID':'abc-123','Name':'StayFlow App Store','DeveloperCertificates':[b'cert'],
                 'Entitlements':{'application-identifier':'MYYWG4APNK.com.diid.stayflow'}}
        imported=hashlib.sha1(b'cert').hexdigest().upper()
        session={'sees_keychain': True}
        def fake_run(args, cwd=None, env=None, capture=False, show_errors=False):
            if args[:2]==['security','cms']:
                self.assertTrue(show_errors)
                self.assertEqual(args[3:5],['-k',str(Path(folder)/'distribution.keychain-db')])
            if args[:2]==['security','create-keychain']:
                Path(args[-1]).write_bytes(b'keychain')
            if args[:2]==['security','delete-keychain']:
                Path(args[-1]).unlink()
            if args[:2]==['security','cms']:
                return plistlib.dumps(profile)
            if args==['security','find-identity','-v','-p','codesigning'] and not session['sees_keychain']:
                return b'     0 valid identities found'
            if args[:2]==['security','find-identity']:
                return f'  1) {imported} "Apple Distribution: StayFlow (MYYWG4APNK)"'.encode()
            return b'login.keychain-db' if capture else b''
        for changed, error in (({}, None), ({'ProvisionedDevices':['device']}, 'App Store'),
                               ({'TeamIdentifier':['OTHER']}, 'identity'),
                               ({'DeveloperCertificates':[b'other']}, 'signing certificate.*'+hashlib.sha1(b'other').hexdigest().upper()+'.*Apple Distribution'),
                               # A launchd daemon searches only the System keychain: fail before Xcode, naming the fix.
                               ({'session':False}, 'search list.*LaunchAgent')):
            with self.subTest(changed=changed), tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as home, \
                    patch.dict(os.environ, {'IOS_PROFILE_BASE64':base64.b64encode(b'0\x80profile').decode(),'IOS_CERTIFICATE_BASE64':'cDEy',
                                            'IOS_CERTIFICATE_PASSWORD':'secret','IOS_TEAM_ID':'MYYWG4APNK'}), \
                    patch.object(build,'run',side_effect=fake_run) as command, patch.object(Path,'home',return_value=Path(home)):
                session['sees_keychain']=changed.get('session', True)
                profile.update({key: value for key, value in changed.items() if key!='session'})
                installed=[Path(home)/folder/'abc-123.mobileprovision' for folder in build.PROFILE_FOLDERS]
                try:
                    with build.ios_signing(Path(folder)) as signing:
                        self.assertIsNone(error)
                        self.assertTrue(all(path.exists() for path in installed))
                        self.assertEqual(signing['team'],'MYYWG4APNK')
                except ValueError as raised:
                    self.assertRegex(str(raised), error)
                self.assertFalse(any(path.exists() for path in installed))
                self.assertFalse((Path(folder)/'distribution.keychain-db').exists())
                calls=[call.args[0] for call in command.call_args_list]
                # While signing, ours is searched before the (locked) login keychain; afterwards the list is restored.
                if ['security','find-identity','-v','-p','codesigning',str(Path(folder)/'distribution.keychain-db')] in calls:
                    self.assertIn(['security','list-keychains','-d','user','-s',str(Path(folder)/'distribution.keychain-db'),'login.keychain-db'],calls)
                self.assertEqual(calls[-2],['security','list-keychains','-d','user','-s','login.keychain-db'])
                profile={**profile, 'TeamIdentifier':['MYYWG4APNK'], 'DeveloperCertificates':[b'cert']}; profile.pop('ProvisionedDevices', None)

    def sign_with(self, profile_bundle, secrets, **options):
        """ios_signing with a fake `security` whose profile is for `profile_bundle`; the profile secret read is `secrets`."""
        import plistlib
        profile = {'TeamIdentifier': ['MYYWG4APNK'], 'UUID': 'abc-123', 'Name': 'Profile', 'DeveloperCertificates': [b'cert'],
                   'Entitlements': {'application-identifier': 'MYYWG4APNK.' + profile_bundle}}
        imported = hashlib.sha1(b'cert').hexdigest().upper()
        def fake_run(args, cwd=None, env=None, capture=False, show_errors=False):
            if args[:2] == ['security', 'create-keychain']:
                Path(args[-1]).write_bytes(b'keychain')
            if args[:2] == ['security', 'delete-keychain']:
                Path(args[-1]).unlink()
            if args[:2] == ['security', 'cms']:
                return plistlib.dumps(profile)
            if args[:2] == ['security', 'find-identity']:
                return f'  1) {imported} "Apple Distribution: StayFlow (MYYWG4APNK)"'.encode()
            return b'login.keychain-db' if capture else b''
        environment = {'IOS_CERTIFICATE_BASE64': 'cDEy', 'IOS_CERTIFICATE_PASSWORD': 'secret', 'IOS_TEAM_ID': 'MYYWG4APNK', **secrets}
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryDirectory() as home, patch.dict(os.environ, environment, clear=True), \
                patch.object(build, 'run', side_effect=fake_run), patch.object(Path, 'home', return_value=Path(home)):
            with build.ios_signing(Path(folder), **options) as signing:
                return signing['team']

    def test_ios_signing_defaults_to_the_production_app_and_its_profile(self):
        production = {'IOS_PROFILE_BASE64': base64.b64encode(b'0\x80profile').decode()}
        self.assertEqual(self.sign_with('com.diid.stayflow', production), 'MYYWG4APNK')
        # Another application's profile is not the App Store app's, and the dev client's secret is not read by default.
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            self.sign_with('com.diid.stayflow.dev', production)
        with self.assertRaisesRegex(ValueError, 'Missing configuration: IOS_PROFILE_BASE64'):
            self.sign_with('com.diid.stayflow', {'IOS_DEV_PROFILE_BASE64': production['IOS_PROFILE_BASE64']})

    def test_ios_signing_for_the_dev_client_reads_its_own_secret_and_accepts_only_its_own_profile(self):
        dev = {'IOS_DEV_PROFILE_BASE64': base64.b64encode(b'0\x80profile').decode()}
        options = {'bundle': 'com.diid.stayflow.dev', 'profile_secret': 'IOS_DEV_PROFILE_BASE64'}
        self.assertEqual(self.sign_with('com.diid.stayflow.dev', dev, **options), 'MYYWG4APNK')
        # The production profile (and a prefix of the dev bundle) is not the dev app's.
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            self.sign_with('com.diid.stayflow', dev, **options)
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            self.sign_with('com.diid.stayflow.dev.extra', dev, **options)
        with self.assertRaisesRegex(ValueError, 'Missing configuration: IOS_DEV_PROFILE_BASE64'):
            self.sign_with('com.diid.stayflow.dev', {'IOS_PROFILE_BASE64': dev['IOS_DEV_PROFILE_BASE64']}, **options)
        with self.assertRaisesRegex(ValueError, 'IOS_DEV_PROFILE_BASE64 holds a decoded plist'):
            self.sign_with('com.diid.stayflow.dev', {'IOS_DEV_PROFILE_BASE64': base64.b64encode(b'<?xml version="1.0"?>').decode()}, **options)

    def test_ios_export_of_the_dev_client_archives_debug_and_checks_the_dev_identity(self):
        import plistlib
        import zipfile
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            signing = {'team': 'TEAM', 'profile': {'Name': 'Dev AppStore'}, 'keychain': folder / 'distribution.keychain-db'}
            def exporting(bundle):
                def succeeding(args, *rest, **options):
                    if args[:2] == ['xcodebuild', '-exportArchive']:
                        exported = Path(args[args.index('-exportPath') + 1]); exported.mkdir(exist_ok=True)
                        with zipfile.ZipFile(exported / 'StayFlowDev.ipa', 'w') as ipa:
                            ipa.writestr('Payload/StayFlowDev.app/Info.plist', plistlib.dumps({
                                'CFBundleIdentifier': bundle, 'CFBundleShortVersionString': '0.1.12', 'CFBundleVersion': '14'}))
                    return b''
                return succeeding
            options = {'bundle': 'com.diid.stayflow.dev', 'configuration': 'Debug', 'project': 'StayFlowDev'}
            with patch.object(build, 'run', side_effect=exporting('com.diid.stayflow.dev')) as command:
                path = build.export_ios(folder, folder / 'out', {'version': '0.1.12', 'build': '14'}, {}, signing, 'dev.ipa', '-jobs 2', **options)
            self.assertEqual(path, folder / 'out' / 'dev.ipa')
            calls = [call.args[0] for call in command.call_args_list]
            archive = next(args for args in calls if args[:3] == ['fastlane', 'run', 'build_app'])
            self.assertIn('configuration:Debug', archive)
            self.assertIn('scheme:StayFlowDev', archive)
            self.assertIn('workspace:' + str(folder / 'ios/StayFlowDev.xcworkspace'), archive)
            self.assertIn('archive_path:' + str(folder / 'StayFlowDev.xcarchive'), archive)
            self.assertIn('-jobs 2', next(a for a in archive if a.startswith('xcargs:')))
            self.assertEqual(calls[-1][calls[-1].index('-archivePath') + 1], str(folder / 'StayFlowDev.xcarchive'))
            # The export maps the dev bundle to its profile, so Xcode cannot sign it with the production one.
            self.assertEqual(plistlib.loads((folder / 'export.plist').read_bytes())['provisioningProfiles'], {'com.diid.stayflow.dev': 'Dev AppStore'})
            # A package of another application is refused: the production app and the dev app never swap identities.
            shutil.rmtree(folder / 'export')
            with patch.object(build, 'run', side_effect=exporting('com.diid.stayflow')), self.assertRaisesRegex(ValueError, 'identity mismatch'):
                build.export_ios(folder, folder / 'out', {'version': '0.1.12', 'build': '14'}, {}, signing, **options)
            shutil.rmtree(folder / 'export')
            with patch.object(build, 'run', side_effect=exporting('com.diid.stayflow.dev')), self.assertRaisesRegex(ValueError, 'identity mismatch'):
                build.export_ios(folder, folder / 'out', {'version': '0.1.12', 'build': '14'}, {}, signing)

    def test_profile_secret_must_be_the_signed_mobileprovision(self):
        import plistlib
        signed=b'0\x82\x01signed'
        self.assertEqual(build.profile_bytes(base64.b64encode(signed).decode()), signed)
        for data, error in ((plistlib.dumps({'UUID':'abc'}), 'decoded plist'),
                            (base64.b64encode(signed), 'twice'),
                            (b'profile', 'not a .mobileprovision')):
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                build.profile_bytes(base64.b64encode(data).decode())

    def test_only_opted_in_commands_show_their_errors(self):
        script=[sys.executable,'-c','import sys; sys.stderr.write("problem decoding"); sys.exit(1)']
        with self.assertRaisesRegex(RuntimeError, 'problem decoding'):
            build.run(script, capture=True, show_errors=True)
        with self.assertRaises(RuntimeError) as hidden:
            build.run(script, capture=True)
        self.assertNotIn('problem decoding', str(hidden.exception))

    def test_ios_archive_asks_for_the_distribution_identity_and_xcodebuild_exports_for_app_store_connect(self):
        import plistlib
        import zipfile
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            output = folder / 'out'
            signing = {'team': 'TEAM', 'profile': {'Name': 'StayFlow AppStore'}, 'keychain': folder / 'distribution.keychain-db'}
            def succeeding(args, *rest, **options):
                if args[:2]==['xcodebuild','-exportArchive']:
                    exported = Path(args[args.index('-exportPath')+1]); exported.mkdir()
                    with zipfile.ZipFile(exported / 'StayFlow.ipa', 'w') as ipa:
                        ipa.writestr('Payload/StayFlow.app/Info.plist', plistlib.dumps({
                            'CFBundleIdentifier': 'com.diid.stayflow', 'CFBundleShortVersionString': '0.1.12', 'CFBundleVersion': '14'}))
                return b''
            with patch.object(build, 'run', side_effect=succeeding) as command:
                self.assertEqual(build.export_ios(folder, output, {'version': '0.1.12', 'build': '14'}, {}, signing), output / 'ios.ipa')
            calls = [call.args[0] for call in command.call_args_list]
            archive = next(args for args in calls if args[:3]==['fastlane','run','build_app'])
            xcargs = next(a for a in archive if a.startswith('xcargs:'))
            # Expo's project asks for "iOS Development"; an App Store profile only lists a distribution certificate.
            self.assertIn('CODE_SIGN_IDENTITY="Apple Distribution"', xcargs)
            self.assertIn("PROVISIONING_PROFILE_SPECIFIER='StayFlow AppStore'", xcargs)
            # Prod builds the Pods like the staging IPA: Xcode 27 refuses their older deployment targets.
            self.assertIn('IPHONEOS_DEPLOYMENT_TARGET=15.1 ARCHS=arm64', xcargs)
            # fastlane only archives; the build log goes to the private folder.
            self.assertIn('skip_package_ipa:true', archive)
            self.assertIn('buildlog_path:'+str(folder/'gym'), archive)
            self.assertFalse(any(a.startswith('export_options:') for a in archive))
            # xcodebuild exports with the method name Xcode 27 knows (fastlane 2.241.1 rejects it), its output kept privately.
            self.assertEqual(calls[-1], ['xcodebuild','-exportArchive','-archivePath',str(folder/'StayFlow.xcarchive'),
                                         '-exportOptionsPlist',str(folder/'export.plist'),'-exportPath',str(folder/'export')])
            self.assertEqual(command.call_args_list[-1].kwargs, {'log': folder/'gym'/'export.log'})
            self.assertEqual(plistlib.loads((folder/'export.plist').read_bytes())['method'], 'app-store-connect')
            # Without options this is the App Store app: Release archive of the StayFlow project, profile of com.diid.stayflow.
            self.assertIn('configuration:Release', archive)
            self.assertIn('scheme:StayFlow', archive)
            self.assertIn('workspace:'+str(folder/'ios/StayFlow.xcworkspace'), archive)
            self.assertEqual(plistlib.loads((folder/'export.plist').read_bytes())['provisioningProfiles'], {'com.diid.stayflow': 'StayFlow AppStore'})
            for step, log in (('fastlane', 'StayFlow-StayFlow.log'), ('xcodebuild', 'export.log')):
                def failing(args, *rest, **options):
                    if args[0]==step:
                        (folder/'gym').mkdir(exist_ok=True)
                        (folder/'gym'/log).write_text('json_key secret-token\n/x/StayFlow.xcodeproj: error: No signing certificate "iOS Distribution" found\n')
                        raise RuntimeError(step + ' step failed (exit 1)')
                    return b''
                with self.subTest(step=step), patch.object(build, 'run', side_effect=failing), self.assertRaises(RuntimeError) as failed:
                    build.export_ios(folder, output, {'version': '0.1.12', 'build': '14'}, {}, signing)
                # Only xcodebuild's error lines are shown, never the rest of the log.
                self.assertIn('No signing certificate "iOS Distribution" found', str(failed.exception))
                self.assertNotIn('secret-token', str(failed.exception))
                (folder/'gym'/log).unlink()

    def test_a_kept_log_receives_the_output_and_stays_out_of_the_error(self):
        with tempfile.TemporaryDirectory() as folder:
            log = Path(folder) / 'tool.log'
            script = [sys.executable, '-c', 'import sys; print("out"); sys.stderr.write("problem token"); sys.exit(3)']
            with self.assertRaises(RuntimeError) as failed:
                build.run(script, log=log)
            self.assertIn('exit 3', str(failed.exception))
            self.assertNotIn('problem token', str(failed.exception))
            self.assertEqual(log.read_text().split(), ['out', 'problem', 'token'])


class StoreLookupTests(unittest.TestCase):
    """The questions the staging lane asks the stores before uploading: does this build number already exist."""
    ACCOUNT = json.dumps({'client_email': 'bot@example.test', 'private_key': 'pem'})
    ASC = {'ASC_KEY_ID': 'KEY1234567', 'ASC_ISSUER_ID': 'issuer-id', 'ASC_PRIVATE_KEY': 'pem'}

    def fake_http(self, answers):
        """Records (method, url, body); `answers` maps (method, path suffix) to a response or an exception."""
        calls = []
        def http(url, token=None, data=None, content_type='application/json', method=None):
            method = method or ('POST' if data is not None else 'GET')
            calls.append((method, url, data, token))
            for (wanted, suffix), answer in answers.items():
                if wanted == method and url.split('?')[0].endswith(suffix):
                    if isinstance(answer, Exception):
                        raise answer
                    return answer
            raise AssertionError(f'unexpected request {method} {url}')
        return http, calls

    def test_play_reads_the_app_bundles_through_a_throwaway_edit_that_is_deleted(self):
        http, calls = self.fake_http({('POST', '/edits'): {'id': 'edit-1'}, ('DELETE', '/edits/edit-1'): {},
                                      ('GET', '/edits/edit-1/bundles'): {'bundles': [{'versionCode': 3293}, {'versionCode': 3294}]}})
        scopes = []
        with patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON': self.ACCOUNT}, clear=True), \
                patch.object(publish, 'google_token', side_effect=lambda config, scope: scopes.append(scope) or 'play-token'), \
                patch.object(publish, 'http', side_effect=http):
            self.assertTrue(publish.play_has_build('3294'))
            self.assertFalse(publish.play_has_build('3295'))
        base = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.diid.stayflow'
        self.assertEqual([(method, url) for method, url, _, _ in calls[:3]],
                         [('POST', base + '/edits'), ('GET', base + '/edits/edit-1/bundles'), ('DELETE', base + '/edits/edit-1')])
        self.assertEqual(calls[0][2], b'{}')
        self.assertEqual({token for *_, token in calls}, {'play-token'})
        self.assertEqual(scopes, ['https://www.googleapis.com/auth/androidpublisher'] * 2)

    def test_play_with_no_bundles_has_no_build(self):
        http, calls = self.fake_http({('POST', '/edits'): {'id': 'e'}, ('GET', '/edits/e/bundles'): {}, ('DELETE', '/edits/e'): {}})
        with patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON': self.ACCOUNT}, clear=True), \
                patch.object(publish, 'google_token', return_value='t'), patch.object(publish, 'http', side_effect=http):
            self.assertFalse(publish.play_has_build('3294'))

    def test_play_deletes_the_edit_even_when_listing_fails_and_keeps_the_real_error(self):
        http, calls = self.fake_http({('POST', '/edits'): {'id': 'e'}, ('GET', '/edits/e/bundles'): publish.StoreApiError(503),
                                      ('DELETE', '/edits/e'): publish.StoreApiError(404)})
        with patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON': self.ACCOUNT}, clear=True), \
                patch.object(publish, 'google_token', return_value='t'), patch.object(publish, 'http', side_effect=http):
            with self.assertRaises(publish.StoreApiError) as error:
                publish.play_has_build('3294')
        self.assertEqual(error.exception.status, 503)
        self.assertEqual([method for method, *_ in calls], ['POST', 'GET', 'DELETE'])

    def test_play_refuses_a_bad_version_code_or_account_before_any_request(self):
        for code in ('03294', '', 'x', '2100000001'):
            with self.subTest(code=code), patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON': self.ACCOUNT}, clear=True), \
                    patch.object(publish, 'google_token') as token, patch.object(publish, 'http') as http:
                with self.assertRaises(ValueError):
                    publish.play_has_build(code)
                token.assert_not_called()
                http.assert_not_called()
        for account in ('[]', '{}', json.dumps({'client_email': 'bot@example.test'}), json.dumps({'client_email': ' ', 'private_key': 'pem'})):
            with self.subTest(account=account), patch.dict(os.environ, {'PLAY_SERVICE_ACCOUNT_JSON': account}, clear=True), \
                    patch.object(publish, 'google_token') as token, patch.object(publish, 'http') as http:
                with self.assertRaisesRegex(ValueError, 'service account'):
                    publish.play_has_build('3294')
                token.assert_not_called()
                http.assert_not_called()

    def ask_testflight(self, builds, apps=None):
        http, calls = self.fake_http({('GET', '/apps'): {'data': [{'id': '6000', 'attributes': {'bundleId': 'com.diid.stayflow'}}]} if apps is None else {'data': apps},
                                      ('GET', '/builds'): {'data': builds}})
        with patch.dict(os.environ, self.ASC, clear=True), patch.object(publish, 'asc_token', return_value='asc-jwt') as token, \
                patch.object(publish, 'http', side_effect=http):
            try:
                return publish.testflight_has_build('11.5123', '0.1.12'), calls, token
            except Exception as error:
                error.calls, error.token = calls, token
                raise

    def test_testflight_finds_a_processed_build_by_app_build_number_and_version(self):
        found, calls, token = self.ask_testflight([{'attributes': {'version': '11.5123', 'processingState': 'VALID'}}])
        self.assertTrue(found)
        token.assert_called_once_with('KEY1234567', 'issuer-id', 'pem')
        import urllib.parse as parse
        (_, apps, _, auth), (_, builds, _, _) = calls
        self.assertEqual(auth, 'asc-jwt')
        self.assertTrue(apps.startswith('https://api.appstoreconnect.apple.com/v1/apps?'))
        self.assertEqual(parse.parse_qs(parse.urlsplit(apps).query)['filter[bundleId]'], ['com.diid.stayflow'])
        self.assertTrue(builds.startswith('https://api.appstoreconnect.apple.com/v1/builds?'))
        query = parse.parse_qs(parse.urlsplit(builds).query)
        self.assertEqual((query['filter[app]'], query['filter[version]'], query['filter[preReleaseVersion.version]']),
                         (['6000'], ['11.5123'], ['0.1.12']))

    def test_testflight_without_the_build_has_nothing_to_record(self):
        found, calls, _ = self.ask_testflight([])
        self.assertFalse(found)

    def test_testflight_waits_for_processing_and_refuses_a_rejected_build(self):
        with self.assertRaisesRegex(RuntimeError, 'still processing.*rerun'):
            self.ask_testflight([{'attributes': {'processingState': 'PROCESSING'}}])
        for state in ('FAILED', 'INVALID', None):
            with self.subTest(state=state), self.assertRaisesRegex(ValueError, 'did not accept it'):
                self.ask_testflight([{'attributes': {'processingState': state}}])

    def test_testflight_ignores_apps_whose_bundle_id_only_starts_with_ours(self):
        # Apple's filter[bundleId] is a prefix match: the dev client app com.diid.stayflow.dev comes back too.
        apps = [{'id': '7000', 'attributes': {'bundleId': 'com.diid.stayflow.dev'}},
                {'id': '6000', 'attributes': {'bundleId': 'com.diid.stayflow'}}]
        found, calls, _ = self.ask_testflight([{'attributes': {'version': '11.5123', 'processingState': 'VALID'}}], apps)
        self.assertTrue(found)
        import urllib.parse as parse
        self.assertEqual(parse.parse_qs(parse.urlsplit(calls[1][1]).query)['filter[app]'], ['6000'])

    def test_testflight_needs_exactly_one_app_and_safe_inputs(self):
        for apps in ([], [{'id': '1', 'attributes': {'bundleId': 'com.diid.stayflow'}}, {'id': '2', 'attributes': {'bundleId': 'com.diid.stayflow'}}],
                     [{'id': '1', 'attributes': {'bundleId': 'com.diid.stayflow.dev'}}]):
            with self.subTest(apps=apps), self.assertRaisesRegex(ValueError, 'exactly one app'):
                self.ask_testflight([], apps)
        for build, version in (('11.5123; x', '0.1.12'), ('', '0.1.12'), ('11.5123', '0.1.x')):
            with self.subTest(build=build, version=version), patch.dict(os.environ, self.ASC, clear=True), \
                    patch.object(publish, 'http') as http:
                with self.assertRaisesRegex(ValueError, 'Invalid TestFlight'):
                    publish.testflight_has_build(build, version)
                http.assert_not_called()

    def share_testflight(self, builds, groups):
        http, calls = self.fake_http({('GET', '/apps'): {'data': [{'id': '6000', 'attributes': {'bundleId': 'com.diid.stayflow'}}]}, ('GET', '/builds'): {'data': builds},
                                      ('GET', '/betaGroups'): {'data': groups}, ('POST', '/betaGroups/g1/relationships/builds'): {}})
        with patch.dict(os.environ, self.ASC, clear=True), patch.object(publish, 'asc_token', return_value='asc-jwt'), \
                patch.object(publish, 'http', side_effect=http):
            publish.testflight_share('11.5123', '0.1.12')
        return calls

    def test_testflight_adds_the_processed_build_to_the_internal_group(self):
        internal = {'id': 'g1', 'attributes': {'name': 'StayFlow Internal', 'isInternalGroup': True}}
        calls = self.share_testflight([{'id': 'b-old', 'attributes': {'processingState': 'INVALID'}},
                                       {'id': 'b1', 'attributes': {'processingState': 'VALID'}}], [internal])
        import urllib.parse as parse
        groups, post = calls[2], calls[3]
        self.assertTrue(groups[1].startswith('https://api.appstoreconnect.apple.com/v1/betaGroups?'))
        query = parse.parse_qs(parse.urlsplit(groups[1]).query)
        self.assertEqual((query['filter[app]'], query['filter[name]'], query['filter[isInternalGroup]']),
                         (['6000'], ['StayFlow Internal'], ['true']))
        self.assertEqual(post[:2], ('POST', 'https://api.appstoreconnect.apple.com/v1/betaGroups/g1/relationships/builds'))
        self.assertEqual(json.loads(post[2]), {'data': [{'type': 'builds', 'id': 'b1'}]})
        self.assertEqual(post[3], 'asc-jwt')

    def test_testflight_share_needs_one_processed_build_and_one_internal_group(self):
        internal = {'id': 'g1', 'attributes': {'name': 'StayFlow Internal'}}
        valid = [{'id': 'b1', 'attributes': {'processingState': 'VALID'}}]
        for builds in ([], [{'id': 'b1', 'attributes': {'processingState': 'PROCESSING'}}]):
            with self.subTest(builds=builds), self.assertRaisesRegex(ValueError, 'no single processed build'):
                self.share_testflight(builds, [internal])
        # filter[name] may match by prefix: only the exact name counts.
        for groups in ([], [{'id': 'g2', 'attributes': {'name': 'StayFlow Internal QA'}}], [internal, dict(internal, id='g3')]):
            with self.subTest(groups=groups), self.assertRaisesRegex(ValueError, 'exactly one internal TestFlight group'):
                self.share_testflight(valid, groups)

    def test_the_dev_client_reaches_its_own_app_in_app_store_connect(self):
        import urllib.parse as parse
        dev = 'com.diid.stayflow.dev'
        # Apple's prefix match returns the dev app only for the dev bundle; the StayFlow app never answers this lookup.
        http, calls = self.fake_http({('GET', '/apps'): {'data': [{'id': '7000', 'attributes': {'bundleId': dev}}]},
                                      ('GET', '/builds'): {'data': [{'id': 'b1', 'attributes': {'processingState': 'VALID'}}]},
                                      ('GET', '/betaGroups'): {'data': [{'id': 'g1', 'attributes': {'name': 'StayFlow Internal'}}]},
                                      ('POST', '/betaGroups/g1/relationships/builds'): {}})
        with patch.dict(os.environ, self.ASC, clear=True), patch.object(publish, 'asc_token', return_value='asc-jwt'), \
                patch.object(publish, 'http', side_effect=http):
            self.assertTrue(publish.testflight_has_build('42', '0.1.14', dev))
            publish.testflight_share('42', '0.1.14', bundle=dev)
        queries = [parse.parse_qs(parse.urlsplit(url).query) for _, url, _, _ in calls]
        # Every lookup of the app is by the dev bundle and every later query by the dev app's id, never com.diid.stayflow.
        self.assertEqual([q['filter[bundleId]'] for q in queries if 'filter[bundleId]' in q], [[dev], [dev]])
        self.assertTrue(all(q['filter[app]'] == ['7000'] for q in queries if 'filter[app]' in q))
        # Same group name in the dev app as in the StayFlow app.
        self.assertIn(['StayFlow Internal'], [q.get('filter[name]') for q in queries])

    def test_the_dev_client_app_must_exist_exactly_once(self):
        dev = {'attributes': {'bundleId': 'com.diid.stayflow.dev'}}
        for apps in ([], [{'id': '1', **dev}, {'id': '2', **dev}], [{'id': '3', 'attributes': {'bundleId': 'com.diid.stayflow.dev.old'}}]):
            http, _ = self.fake_http({('GET', '/apps'): {'data': apps}})
            with self.subTest(apps=apps), patch.dict(os.environ, self.ASC, clear=True), patch.object(publish, 'asc_token', return_value='t'), \
                    patch.object(publish, 'http', side_effect=http), self.assertRaisesRegex(ValueError, 'exactly one app com.diid.stayflow.dev'):
                publish.testflight_has_build('42', '0.1.14', 'com.diid.stayflow.dev')

    def test_the_dev_client_upload_names_its_app_and_keeps_the_internal_wait(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, self.ASC), \
                patch.object(publish, 'fastlane_check'), patch.object(publish, 'run') as command:
            publish.testflight(Path(folder) / 'stayflow-dev.ipa', 'DEV feature/x abcdef0', 'com.diid.stayflow.dev')
            args = command.call_args.args[0]
            self.assertIn('app_identifier:com.diid.stayflow.dev', args)
            self.assertNotIn('app_identifier:com.diid.stayflow', args)
            self.assertIn('changelog:DEV feature/x abcdef0', args)
            self.assertIn('skip_waiting_for_build_processing:false', args)
            self.assertIn('wait_processing_timeout_duration:1800', args)
            self.assertIn('distribute_external:false', args)

    def test_der_signatures_become_fixed_width_jwt_signatures(self):
        short = bytes([0x30, 0x08, 0x02, 0x02, 0x01, 0x02, 0x02, 0x02, 0x03, 0x04])
        self.assertEqual(publish.der_to_raw(short), b'\x00' * 30 + b'\x01\x02' + b'\x00' * 30 + b'\x03\x04')
        r, s = b'\x81' + b'\x11' * 31, b'\x7f' + b'\x22' * 31  # r needs a leading zero in DER; the long form header follows
        der = bytes([0x30, 0x81, 0x45, 0x02, 0x21, 0x00]) + r + bytes([0x02, 0x20]) + s
        self.assertEqual(publish.der_to_raw(der), r + s)
        for broken in (b'', b'\x31' + short[1:], short[:6], bytes([0x30, 0x82]) + short[2:], short[:2] + b'\x03' + short[3:]):
            with self.subTest(broken=broken), self.assertRaises(ValueError):
                publish.der_to_raw(broken)

    @unittest.skipUnless(__import__('shutil').which('openssl'), 'openssl is the signing tool of the store adapters')
    def test_the_app_store_connect_token_is_a_valid_es256_jwt(self):
        with tempfile.TemporaryDirectory() as folder:
            key, public = Path(folder) / 'key.pem', Path(folder) / 'public.pem'
            subprocess.run(['openssl', 'genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', str(key)],
                           check=True, capture_output=True)
            subprocess.run(['openssl', 'pkey', '-in', str(key), '-pubout', '-out', str(public)], check=True, capture_output=True)
            for pem in (key.read_text(), key.read_text().replace('\n', '\\n')):  # the secret may carry escaped newlines
                token = publish.asc_token('KEY1234567', 'issuer-id', pem)
                header, claims, signature = token.split('.')
                def decode(value):
                    return base64.urlsafe_b64decode(value + '=' * (-len(value) % 4))
                self.assertEqual(json.loads(decode(header)), {'alg': 'ES256', 'kid': 'KEY1234567', 'typ': 'JWT'})
                body = json.loads(decode(claims))
                self.assertEqual((body['iss'], body['aud']), ('issuer-id', 'appstoreconnect-v1'))
                self.assertEqual(body['exp'] - body['iat'], 600)
                raw = decode(signature)
                self.assertEqual(len(raw), 64)
                def integer(value):
                    value = value.lstrip(b'\x00')
                    value = b'\x00' + value if value[0] >= 0x80 else value
                    return bytes([0x02, len(value)]) + value
                body_der = integer(raw[:32]) + integer(raw[32:])
                (Path(folder) / 'signature.der').write_bytes(bytes([0x30, len(body_der)]) + body_der)
                (Path(folder) / 'message').write_text(header + '.' + claims)
                verified = subprocess.run(['openssl', 'dgst', '-sha256', '-verify', str(public), '-signature',
                                           str(Path(folder) / 'signature.der'), str(Path(folder) / 'message')], capture_output=True)
                self.assertEqual(verified.returncode, 0, verified.stdout)

    def test_google_tokens_carry_the_requested_scope_and_default_to_the_chrome_store(self):
        for arguments, scope in (((), 'https://www.googleapis.com/auth/chromewebstore'),
                                 (('https://www.googleapis.com/auth/androidpublisher',), 'https://www.googleapis.com/auth/androidpublisher')):
            with self.subTest(scope=scope), patch.object(publish, 'openssl_sign', return_value=b'sig') as sign, \
                    patch.object(publish, 'http', return_value={'access_token': 'granted'}) as http:
                self.assertEqual(publish.google_token({'client_email': 'bot@example.test', 'private_key': 'pem'}, *arguments), 'granted')
                sign.assert_called_once()
                assertion = __import__('urllib.parse').parse.parse_qs(http.call_args.kwargs['data'].decode())['assertion'][0]
                claims = json.loads(base64.urlsafe_b64decode(assertion.split('.')[1] + '=='))
                self.assertEqual((claims['iss'], claims['scope']), ('bot@example.test', scope))

    def test_http_supports_methods_and_empty_responses(self):
        class Response:
            def __init__(self, body):
                self.body = body
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self):
                return self.body
        opener = Mock()
        with patch.object(publish.urllib.request, 'build_opener', return_value=opener):
            opener.open.return_value = Response(b'')
            self.assertEqual(publish.http('https://store.test/edits/1', 'token', method='DELETE'), {})
            request = opener.open.call_args.args[0]
            self.assertEqual((request.get_method(), request.get_header('Authorization')), ('DELETE', 'Bearer token'))
            opener.open.return_value = Response(b'{"id": "edit-1"}')
            self.assertEqual(publish.http('https://store.test/edits', 'token', b'{}', method='POST'), {'id': 'edit-1'})
            self.assertEqual(opener.open.call_args.args[0].get_method(), 'POST')
            opener.open.return_value = Response(b'{}')
            publish.http('https://store.test/edits', 'token')
            self.assertEqual(opener.open.call_args.args[0].get_method(), 'GET')

    def ask_app_store(self, rows, included=(), apps=None, answer=None):
        reply = {'data': rows, 'included': list(included)} if answer is None else answer
        http, calls = self.fake_http({('GET', '/apps'): {'data': [{'id': '6000', 'attributes': {'bundleId': 'com.diid.stayflow'}}]} if apps is None else {'data': apps},
                                      ('GET', '/apps/6000/appStoreVersions'): reply})
        with patch.dict(os.environ, self.ASC, clear=True), patch.object(publish, 'asc_token', return_value='asc-jwt'), \
                patch.object(publish, 'http', side_effect=http):
            try:
                return publish.app_store_serves_build('13', '0.1.9'), calls
            except Exception as error:
                error.calls = calls
                raise

    @staticmethod
    def store_version(state_key='appVersionState', state='READY_FOR_DISTRIBUTION', build='b1'):
        return {'type': 'appStoreVersions', 'id': 'v1', 'attributes': {'versionString': '0.1.9', state_key: state},
                'relationships': {'build': {'data': None if build is None else {'type': 'builds', 'id': build}}}}

    @staticmethod
    def attached_build(number='13', build='b1'):
        return {'type': 'builds', 'id': build, 'attributes': {'version': number}}

    def test_app_store_serves_a_live_version_with_this_build_attached(self):
        served, calls = self.ask_app_store([self.store_version()], [self.attached_build()])
        self.assertTrue(served)
        import urllib.parse as parse
        (_, apps, _, auth), (method, versions, _, _) = calls
        self.assertEqual((auth, method), ('asc-jwt', 'GET'))
        self.assertEqual(parse.parse_qs(parse.urlsplit(apps).query)['filter[bundleId]'], ['com.diid.stayflow'])
        self.assertEqual(parse.urlsplit(versions).path, '/v1/apps/6000/appStoreVersions')
        query = parse.parse_qs(parse.urlsplit(versions).query)
        self.assertEqual((query['filter[versionString]'], query['filter[platform]'], query['include']),
                         (['0.1.9'], ['IOS'], ['build']))

    def test_app_store_accepts_the_deprecated_ready_for_sale_name_too(self):
        served, _ = self.ask_app_store([self.store_version('appStoreState', 'READY_FOR_SALE')], [self.attached_build()])
        self.assertTrue(served)

    def test_app_store_does_not_serve_a_version_that_is_not_released(self):
        for key, state in (('appVersionState', 'WAITING_FOR_REVIEW'), ('appVersionState', 'PENDING_DEVELOPER_RELEASE'),
                           ('appVersionState', 'REPLACED_WITH_NEW_VERSION'), ('appStoreState', 'IN_REVIEW')):
            with self.subTest(state=state):
                served, _ = self.ask_app_store([self.store_version(key, state)], [self.attached_build()])
                self.assertFalse(served)
        self.assertFalse(self.ask_app_store([])[0])

    def test_app_store_serving_another_build_or_none_is_not_this_build(self):
        self.assertFalse(self.ask_app_store([self.store_version()], [self.attached_build('12')])[0])
        self.assertFalse(self.ask_app_store([self.store_version(build=None)], [self.attached_build()])[0])
        self.assertFalse(self.ask_app_store([self.store_version(build='b2')], [self.attached_build()])[0])

    def test_app_store_read_failures_are_errors_not_answers(self):
        with self.assertRaises(publish.StoreApiError) as error:
            self.ask_app_store([], answer=publish.StoreApiError(403))
        self.assertEqual(error.exception.status, 403)
        for answer in ({}, {'data': {}}):
            with self.subTest(answer=answer), self.assertRaisesRegex(ValueError, 'version list'):
                self.ask_app_store([], answer=answer)
        with self.assertRaisesRegex(ValueError, 'state of the App Store version'):
            self.ask_app_store([{'attributes': {'versionString': '0.1.9'}}])
        with self.assertRaisesRegex(ValueError, 'exactly one app'):
            self.ask_app_store([], apps=[])

    def test_app_store_refuses_unsafe_inputs_before_any_request(self):
        for build, version in (('13; x', '0.1.9'), ('', '0.1.9'), ('13', '0.1.x')):
            with self.subTest(build=build, version=version), patch.dict(os.environ, self.ASC, clear=True), \
                    patch.object(publish, 'http') as http:
                with self.assertRaisesRegex(ValueError, 'Invalid App Store'):
                    publish.app_store_serves_build(build, version)
                http.assert_not_called()


class VersionCodeTests(unittest.TestCase):
    def test_the_generated_project_gets_exactly_the_run_number(self):
        with tempfile.TemporaryDirectory() as directory:
            gradle = Path(directory) / 'build.gradle'
            gradle.write_text('android {\n    defaultConfig {\n        versionCode 16\n        versionName "0.1.12"\n    }\n}\n')
            build.set_android_version_code(gradle, '3294')
            self.assertEqual(gradle.read_text(), 'android {\n    defaultConfig {\n        versionCode 3294\n        versionName "0.1.12"\n    }\n}\n')
            for content, code in (('versionName 1\n', '3294'), ('versionCode 1\nversionCode 2\n', '3294'),
                                  ('versionCode 1\n', '0'), ('versionCode 1\n', '1.5'), ('versionCode 1\n', ''), ('versionCode 1\n', None)):
                gradle.write_text(content)
                with self.subTest(content=content, code=code), self.assertRaises(ValueError):
                    build.set_android_version_code(gradle, code)
                self.assertEqual(gradle.read_text(), content)  # a refusal leaves the project untouched


class AabVerificationTests(unittest.TestCase):
    """Production and the staging Play lane check a bundle with the same function."""
    def check(self, manifest=None, jar='jar verified.', certificate='SHA256: AA:BB:CC', fingerprint='aabbcc'):
        manifest = {'/manifest/@package':'com.diid.stayflow','/manifest/@android:versionCode':'3294',
                    '/manifest/@android:versionName':'0.1.12', **(manifest or {})}
        def tool(args, **kwargs):
            if args[0] == 'java':
                return (manifest[args[-1].removeprefix('--xpath=')] + '\n').encode()
            return (jar if args[0] == 'jarsigner' else certificate).encode()
        with patch.dict(os.environ, {'BUNDLETOOL_JAR':'/bundletool.jar','ANDROID_SIGNING_SHA256':fingerprint}, clear=True), \
                patch.object(build,'run',side_effect=tool):
            build.verify_aab(Path('x.aab'), {'version':'0.1.12','build':'3294'}, {})

    def test_the_expected_identity_and_signature_pass(self):
        self.check()
        self.check(fingerprint='AA:BB:CC')

    def test_any_other_identity_or_signature_is_refused(self):
        for changes, message in (({'/manifest/@package':'com.other.app'}, 'identity'),
                                 ({'/manifest/@android:versionCode':'3295'}, 'identity'),
                                 ({'/manifest/@android:versionName':'0.1.11'}, 'identity')):
            with self.subTest(changes=changes), self.assertRaisesRegex(ValueError, message):
                self.check(changes)
        with self.assertRaisesRegex(ValueError, 'signature verification'):
            self.check(jar='jar is unsigned.')
        with self.assertRaisesRegex(ValueError, 'fingerprint mismatch'):
            self.check(fingerprint='ddeeff')


class ReleaseNoticeTests(unittest.TestCase):
    """The production backend hears about a build through one authenticated PUT of the sealed identity."""
    def serve(self, status, reply):
        seen=[]
        class Handler(BaseHTTPRequestHandler):
            def do_PUT(self):
                body=self.rfile.read(int(self.headers['Content-Length']))
                seen.append((self.path,self.headers['Authorization'],self.headers['Content-Type'],self.headers['User-Agent'],
                            json.loads(body)))
                payload=json.dumps(reply).encode()
                self.send_response(status); self.send_header('Content-Length',str(len(payload))); self.end_headers()
                self.wfile.write(payload)
            def log_message(self,*args): pass
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        env=patch.dict(os.environ,{'DISTRIBUTION_API_ORIGIN':f'http://127.0.0.1:{server.server_port}',
                                   'APP_RELEASE_PUBLISH_TOKEN':'publish-token'})
        env.start(); self.addCleanup(env.stop)
        return seen

    def test_publishes_the_sealed_version_and_build_with_the_publish_token(self):
        seen=self.serve(200,{'platform':'IOS','version':'0.1.9','build':'13','published':True})
        with patch.object(release_notice,'app_store_serves_build',return_value=True) as served:
            self.assertEqual(release_notice.announce('ios',release('ios',number='13')),'published')
        served.assert_called_once_with('13','0.1.9')
        self.assertEqual(seen,[('/api/configuration/app-updates/releases/IOS','Bearer publish-token','application/json',
                                release_notice.USER_AGENT,
                                {'version':'0.1.9','build':'13'})])

    def test_ios_waits_for_the_app_store_and_sends_nothing_until_it_serves_the_build(self):
        seen=self.serve(200,{'platform':'IOS','version':'0.1.9','build':'13','published':True})
        with patch.object(release_notice,'app_store_serves_build',return_value=False), \
                contextlib.redirect_stdout(io.StringIO()) as printed:
            self.assertEqual(release_notice.announce('ios',release('ios',number='13')),'awaiting-app-store-release')
        self.assertEqual(seen,[])
        self.assertIn('::notice::',printed.getvalue())
        self.assertIn('waits for the App Store release',printed.getvalue())
        self.assertIn('CD iOS Update Notice',printed.getvalue())
        self.assertNotIn('platform=ios',printed.getvalue())

    def test_ios_announces_only_the_build_the_app_store_serves(self):
        seen=self.serve(200,{'platform':'IOS','version':'0.1.9','build':'13','published':True})
        def store(served_build):
            def http(url,token=None,data=None,content_type='application/json',method=None):
                if '/appStoreVersions' in url:
                    return {'data':[{'id':'v1','attributes':{'appVersionState':'READY_FOR_DISTRIBUTION'},
                                     'relationships':{'build':{'data':{'type':'builds','id':'b1'}}}}],
                            'included':[{'type':'builds','id':'b1','attributes':{'version':served_build}}]}
                return {'data':[{'id':'6000','attributes':{'bundleId':'com.diid.stayflow'}}]}
            return http
        for served_build,expected in (('13','published'),('12','awaiting-app-store-release')):
            with self.subTest(served=served_build), patch.dict(os.environ,StoreLookupTests.ASC), \
                    patch.object(publish,'asc_token',return_value='asc-jwt'), \
                    patch.object(publish,'http',side_effect=store(served_build)), \
                    contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(release_notice.announce('ios',release('ios',number='13')),expected)
        self.assertEqual([body for *_,body in seen],[{'version':'0.1.9','build':'13'}])

    def test_ios_stops_without_a_notice_when_the_app_store_cannot_be_read(self):
        seen=self.serve(200,{'platform':'IOS','version':'0.1.9','build':'13','published':True})
        with patch.object(release_notice,'app_store_serves_build',side_effect=publish.StoreApiError(500)):
            with self.assertRaisesRegex(publish.StoreApiError,'HTTP 500'):
                release_notice.announce('ios',release('ios',number='13'))
        self.assertEqual(seen,[])

    def test_android_and_the_extension_never_ask_the_app_store(self):
        self.serve(200,{'platform':'ANDROID','version':'0.1.9','build':'13','published':True})
        with patch.object(release_notice,'app_store_serves_build') as served:
            self.assertEqual(release_notice.announce('android',release()),'published')
        served.assert_not_called()

    def test_an_admin_withdrawal_is_reported_not_overridden(self):
        self.serve(200,{'platform':'ANDROID','version':'0.1.9','build':'3300','published':False})
        self.assertEqual(release_notice.announce('android',release(number='3300')),'withdrawn-by-admin')

    def test_a_refusal_or_another_stored_build_fails_without_echoing_the_token(self):
        self.serve(401,{'code':'APP_RELEASE_PUBLISH_UNAUTHENTICATED'})
        with self.assertRaisesRegex(RuntimeError,'HTTP 401') as failure: release_notice.announce('android',release())
        self.assertNotIn('publish-token',str(failure.exception))
        self.serve(200,{'platform':'ANDROID','version':'0.1.9','build':'12','published':True})
        with self.assertRaisesRegex(RuntimeError,'not stored'): release_notice.announce('android',release())

    def test_an_unreachable_backend_fails(self):
        with patch.dict(os.environ,{'DISTRIBUTION_API_ORIGIN':'http://127.0.0.1:9','APP_RELEASE_PUBLISH_TOKEN':'t'}):
            with self.assertRaisesRegex(RuntimeError,'could not reach'): release_notice.announce('android',release())


class WorkflowTests(unittest.TestCase):
    def test_main_trigger_and_disabled_lane_gate(self):
        import yaml
        root=Path(__file__).resolve().parents[4]
        workflow=yaml.safe_load((root/'.github/workflows/cd-distribution.yaml').read_text())
        events=workflow.get('on',workflow.get(True))
        self.assertEqual(events['push']['branches'],['main'])
        for app in core.APPS:
            self.assertEqual(workflow['jobs'][app]['if'],f"needs.plan.outputs.{app} == 'true'")
            self.assertIn('seal', workflow['jobs'][app]['needs'])
            self.assertIn(f'run.py upload {app}', str(workflow['jobs'][app]['steps']))
        self.assertEqual(workflow['jobs']['extension']['runs-on'], 'stayflow-distribution')
        self.assertEqual(workflow['jobs']['android']['runs-on'], 'stayflow-distribution-android')
        self.assertFalse(workflow['concurrency']['cancel-in-progress'])
        # Every store lane announces its build to the production backend.
        for app in ('android','ios','extension'):
            self.assertIn('APP_RELEASE_PUBLISH_TOKEN: ${{ secrets.APP_RELEASE_PUBLISH_TOKEN }}',
                          yaml.safe_dump(workflow['jobs'][app]['steps'], width=1000).replace("'",''))

    def test_prod_builds_run_only_in_prod_seal_on_the_same_runners(self):
        import yaml
        root=Path(__file__).resolve().parents[4]
        workflow=yaml.safe_load((root/'.github/workflows/prod-seal.yaml').read_text())
        runners={'extension':'stayflow-distribution','android':'stayflow-distribution-android','ios':'stayflow-ios'}
        for app, runner in runners.items():
            job=workflow['jobs'][app]
            self.assertEqual(job['runs-on'], runner)
            self.assertIn(f'run.py build {app}', str(job['steps']))
            self.assertIn(f'DISTRIBUTION_{app.upper()}_BUILD_ENV_JSON', str(job))
            # Store credentials stay on main; building needs only signing material.
            self.assertNotIn('PLAY_SERVICE_ACCOUNT_JSON', str(job))
            self.assertNotIn('ASC_PRIVATE_KEY', str(job))
            self.assertNotIn('CWS_SERVICE_ACCOUNT_JSON', str(job))


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.output=Path(self.folder.name)
        self.sha='a'*40
        self.env=patch.dict(os.environ, {
            'GITHUB_REF':'refs/heads/release/v0.1.9', 'GITHUB_SHA':self.sha,
            'GITHUB_REPOSITORY':'PhucBruh/stayflow','GITHUB_API_URL':'https://gitea.test/api/v1',
            'GITHUB_OUTPUT':str(self.output/'github-output'),
            'DISTRIBUTION_GITEA_TOKEN':'test','DISTRIBUTION_API_ORIGIN':'https://api.test',
            'DISTRIBUTION_CONFIG_REVISION':'1','DISTRIBUTION_INITIAL_VERSION':'0.1.9','RUN_NUMBER':'3300',
            'PLAY_SERVICE_ACCOUNT_JSON':'{}','PLAY_TRACK':'MVP','ANDROID_SIGNING_SHA256':'fingerprint',
            'APP_RELEASE_PUBLISH_TOKEN':'publish-token'}, clear=True)
        self.env.start(); self.addCleanup(self.env.stop)
        self.values={}
        self.ledger=Mock(name='ledger'); self.ledger.previous.return_value=None
        self.ledger.name='stayflow-distribution-android'
        self.stored_under={}
        self.ledger.read.side_effect=lambda key,name:self.values.get(name) if self.stored_under.get(name)==key else None
        self.ledger.put.side_effect=lambda key,name,data:(self.values.__setitem__(name,data),self.stored_under.__setitem__(name,key))
        def fake_build(app,output,current):
            (output/'android.aab').write_bytes(b'signed bundle')
            (output/'android.apk').write_bytes(b'signed apk')
            return ['android.aab','android.apk']
        patches={
            'git':dict(return_value=self.sha),
            'Api':dict(return_value=Mock(json=Mock(return_value={'commit':{'id':self.sha}}))),
            'Ledger':dict(return_value=self.ledger),'verify_gate':dict(return_value=self.sha),
            'identity':dict(side_effect=lambda app,root=None,build=None:release(app=app,number=build)),
            'source_fingerprint':dict(return_value='source'),
            'verify_aab':dict(), 'publish':dict(return_value='uploaded-track'),
            'announce':dict(return_value='published')}
        self.mocks={}
        for name,kw in patches.items():
            p=patch.object(delivery,name,**kw); self.mocks[name]=p.start(); self.addCleanup(p.stop)
        p=patch.object(build,'build',side_effect=fake_build); self.mocks['build']=p.start(); self.addCleanup(p.stop)

    def sealed(self, app='android'):
        """Prod seal on the release head, then the seal main reads; later calls run on main."""
        out=self.output/('build-'+app); out.mkdir(exist_ok=True)
        with contextlib.redirect_stdout(io.StringIO()):
            entry=delivery.prepare(app,out)
        entry={key:value for key,value in entry.items() if key!='state'}
        os.environ['GITHUB_REF']='refs/heads/main'
        apps={name:None for name in core.APPS}; apps[app]=entry
        return {'schema':1,'tree':self.sha,'apps':apps,'warnings':['IPA build failure; sealed without IPA']}

    def deliver(self, seal, app='android'):
        out=self.output/('upload-'+app+str(len(list(self.output.iterdir())))); out.mkdir()
        return delivery.deliver(app,out,seal)

    def test_prod_seal_persists_binary_then_manifest_and_never_calls_a_store(self):
        self.sealed()
        names=[call.args[1] for call in self.ledger.put.call_args_list]
        self.assertEqual(names,['android.aab','android.apk','manifest.json'])
        self.mocks['publish'].assert_not_called()

    def test_prod_build_refuses_outside_release_branches(self):
        os.environ['GITHUB_REF']='refs/heads/main'
        with self.assertRaisesRegex(ValueError,'release'): delivery.prepare('android',self.output)
        self.mocks['build'].assert_not_called()

    def test_prod_build_rerun_restores_the_ledger_instead_of_rebuilding(self):
        self.sealed()
        os.environ['GITHUB_REF']='refs/heads/release/v0.1.9'
        out=self.output/'again'; out.mkdir()
        with contextlib.redirect_stdout(io.StringIO()): delivery.prepare('android',out)
        self.assertEqual(self.mocks['build'].call_count,1)
        self.assertEqual((out/'android.aab').read_bytes(),b'signed bundle')

    def test_success_uploads_sealed_bytes_before_receipt_without_building(self):
        seal=self.sealed()
        result=self.deliver(seal)
        self.assertEqual(result['state'],'uploaded-track')
        names=[call.args[1] for call in self.ledger.put.call_args_list]
        self.assertEqual(names,['android.aab','android.apk','manifest.json','upload-attempt.json','receipt.json'])
        self.assertEqual(self.mocks['build'].call_count,1)

    def test_upload_never_builds_even_when_the_ledger_is_empty(self):
        seal=self.sealed(); self.values.clear()
        with self.assertRaisesRegex(ValueError,'refusing to upload or rebuild'): self.deliver(seal)
        self.assertEqual(self.mocks['build'].call_count,1)
        self.mocks['publish'].assert_not_called()

    def test_altered_ledger_manifest_blocks_upload(self):
        seal=self.sealed()
        self.values['manifest.json']=self.values['manifest.json'].replace(b'MVP',b'internal')
        with self.assertRaisesRegex(ValueError,'altered'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_altered_binary_blocks_upload(self):
        seal=self.sealed(); self.values['android.aab']=b'tampered'
        with self.assertRaisesRegex(ValueError,'corrupt'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_seal_of_another_tree_blocks_upload(self):
        seal=self.sealed(); seal['tree']='c'*40
        with self.assertRaisesRegex(ValueError,'tree'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_sealed_identity_must_match_main_configuration(self):
        seal=self.sealed(); os.environ['DISTRIBUTION_CONFIG_REVISION']='2'
        with self.assertRaisesRegex(ValueError,'identity'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_missing_ipa_warns_and_uploads_nothing(self):
        seal=self.sealed()
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            result=self.deliver(seal,'ios')
        self.assertEqual(result['state'],'not-sealed')
        self.assertIn('::warning::',printed.getvalue())
        self.mocks['publish'].assert_not_called()

    def test_failed_upload_retry_blocks_before_second_mutation(self):
        seal=self.sealed()
        self.mocks['publish'].side_effect=TimeoutError()
        with self.assertRaises(TimeoutError): self.deliver(seal)
        self.assertNotIn('receipt.json',self.values)
        with self.assertRaisesRegex(ValueError,'uncertain'): self.deliver(seal)
        self.assertEqual(self.mocks['publish'].call_count,1)

    def test_acknowledged_retry_reuses_exact_binary(self):
        seal=self.sealed()
        self.mocks['publish'].side_effect=TimeoutError()
        with self.assertRaises(TimeoutError): self.deliver(seal)
        os.environ['DISTRIBUTION_RETRY_ACK']=hashlib.sha256(self.values['manifest.json']).hexdigest()
        self.mocks['publish'].side_effect=None
        self.assertEqual(self.deliver(seal)['state'],'uploaded-track')
        self.assertEqual(self.mocks['build'].call_count,1)
        self.assertEqual(self.mocks['publish'].call_count,2)

    def test_a_successful_upload_announces_the_sealed_build_once_after_its_receipt(self):
        seal=self.sealed()
        order=[]
        self.ledger.put.side_effect=lambda key,name,data:(order.append(name),self.values.__setitem__(name,data),
                                                          self.stored_under.__setitem__(name,key))
        self.mocks['announce'].side_effect=lambda app,receipt:order.append('announce') or 'published'
        result=self.deliver(seal)
        self.mocks['announce'].assert_called_once()
        app,receipt=self.mocks['announce'].call_args.args
        self.assertEqual((app,receipt['version'],receipt['build']),('android','0.1.9','3300'))
        self.assertEqual(order[-2:],['receipt.json','announce'])
        self.assertEqual(result['notice'],'published')

    def test_a_failed_or_blocked_upload_announces_nothing(self):
        seal=self.sealed()
        self.mocks['publish'].side_effect=TimeoutError()
        with self.assertRaises(TimeoutError): self.deliver(seal)
        self.mocks['publish'].side_effect=None
        with self.assertRaisesRegex(ValueError,'uncertain'): self.deliver(seal)
        self.mocks['announce'].assert_not_called()

    def test_missing_publish_token_blocks_before_upload(self):
        seal=self.sealed(); del os.environ['APP_RELEASE_PUBLISH_TOKEN']
        with self.assertRaisesRegex(ValueError,'APP_RELEASE_PUBLISH_TOKEN'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()
        self.mocks['announce'].assert_not_called()

    def test_a_rerun_after_a_failed_notice_announces_again_without_uploading(self):
        seal=self.sealed()
        self.mocks['announce'].side_effect=RuntimeError('Release notice for ANDROID failed (HTTP 502)')
        with self.assertRaisesRegex(RuntimeError,'Release notice'): self.deliver(seal)
        self.assertIn('receipt.json',self.values)
        self.ledger.previous.return_value=json.loads(self.values['receipt.json'])
        self.mocks['announce'].side_effect=None
        result=self.deliver(seal)
        self.assertEqual((result['state'],result['notice']),('already-uploaded','published'))
        self.assertEqual(self.mocks['publish'].call_count,1)
        self.assertEqual(self.mocks['announce'].call_args.args[1]['build'],'3300')

    def test_the_extension_is_announced_as_its_sealed_manifest_version(self):
        self.assertEqual(release_notice.PLATFORMS['extension'],'EXTENSION')

    def test_already_uploaded_does_not_send(self):
        seal=self.sealed()
        receipt=self.deliver(seal)
        self.ledger.previous.return_value=receipt
        self.assertEqual(self.deliver(seal)['state'],'already-uploaded')
        self.assertEqual(self.mocks['publish'].call_count,1)

    def test_stale_main_blocks_before_upload(self):
        seal=self.sealed()
        self.mocks['Api'].return_value.json.return_value={'commit':{'id':'b'*40}}
        with self.assertRaisesRegex(ValueError,'Main advanced'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_upload_requires_main(self):
        seal=self.sealed(); os.environ['GITHUB_REF']='refs/heads/release/v0.1.9'
        with self.assertRaisesRegex(ValueError,'main'): self.deliver(seal)

    def test_missing_store_credential_blocks_before_upload(self):
        seal=self.sealed(); del os.environ['PLAY_SERVICE_ACCOUNT_JSON']
        with self.assertRaisesRegex(ValueError,'PLAY_SERVICE_ACCOUNT_JSON'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_missing_track_blocks_before_build(self):
        del os.environ['PLAY_TRACK']
        with self.assertRaisesRegex(ValueError,'PLAY_TRACK'): delivery.prepare('android',self.output)
        self.mocks['build'].assert_not_called()

    def test_track_is_recorded_and_cannot_silently_reuse_another_destination(self):
        seal=self.sealed()
        receipt=self.deliver(seal)
        self.assertEqual(receipt['track'],'MVP')
        self.ledger.previous.return_value=receipt
        os.environ['PLAY_TRACK']='internal'
        with self.assertRaisesRegex(ValueError,'identity'): self.deliver(seal)
        self.assertEqual(self.mocks['publish'].call_count,1)

    def test_android_build_is_the_seal_run_number_and_cd_never_recomputes_it(self):
        seal=self.sealed()
        self.assertEqual(seal['apps']['android']['build'],'3300')
        self.assertEqual(seal['apps']['android']['key'],'0.1.9-3300')
        self.assertEqual(self.mocks['build'].call_args.args[2]['build'],'3300')
        os.environ['RUN_NUMBER']='9999'  # CD's own run: it must not matter
        result=self.deliver(seal)
        self.assertEqual((result['state'],result['build'],result['key']),('uploaded-track','3300','0.1.9-3300'))
        sealed_identity=self.mocks['verify_aab'].call_args.args[1]
        self.assertEqual((sealed_identity['version'],sealed_identity['build']),('0.1.9','3300'))
        self.assertEqual(self.mocks['verify_aab'].call_args.args[0].name,'android.aab')
        # The bundle check runs with no store credentials in its environment.
        self.assertFalse([key for key in self.mocks['verify_aab'].call_args.args[2] if key.startswith(('PLAY_','DISTRIBUTION_'))])
        self.assertEqual(self.mocks['verify_aab'].call_args.args[2]['ANDROID_SIGNING_SHA256'],'fingerprint')

    def test_aab_that_does_not_carry_the_sealed_identity_blocks_upload(self):
        seal=self.sealed()
        self.mocks['verify_aab'].side_effect=ValueError('Packaged AAB identity mismatch')
        with self.assertRaisesRegex(ValueError,'Packaged AAB identity mismatch'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()
        self.assertNotIn('upload-attempt.json',self.values)

    def test_sealed_version_must_still_be_main_source_version(self):
        seal=self.sealed()
        self.mocks['identity'].side_effect=lambda app,root=None,build=None:release(app=app,version='0.1.10',number=build)
        with self.assertRaisesRegex(ValueError,'identity'): self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_a_sealed_build_that_is_not_a_run_number_blocks_upload(self):
        seal=self.sealed()
        manifest=json.loads(self.values['manifest.json'])
        for broken in ('x','0','12.5','2100000001'):
            with self.subTest(build=broken):
                self.values['manifest.json']=core.encode({**manifest,'build':broken})
                seal['apps']['android']['manifest_sha256']=hashlib.sha256(self.values['manifest.json']).hexdigest()
                with patch.object(delivery,'identity',lambda app,root=None,build=None:core.identity(app,Path(__file__).resolve().parents[4],build)), \
                        self.assertRaisesRegex(ValueError,'run number'):
                    self.deliver(seal)
        self.mocks['publish'].assert_not_called()

    def test_a_new_seal_dispatch_builds_a_new_bundle_with_its_own_number(self):
        self.sealed()
        os.environ.update(GITHUB_REF='refs/heads/release/v0.1.9',RUN_NUMBER='3301')
        out=self.output/'second'; out.mkdir()
        with contextlib.redirect_stdout(io.StringIO()): entry=delivery.prepare('android',out)
        self.assertEqual((self.mocks['build'].call_count,entry['key'],entry['build']),(2,'0.1.9-3301','3301'))

    def test_android_needs_the_seal_run_number(self):
        del os.environ['RUN_NUMBER']
        with self.assertRaisesRegex(ValueError,'RUN_NUMBER'): delivery.prepare('android',self.output)
        os.environ['RUN_NUMBER']='07'
        root=Path(__file__).resolve().parents[4]
        with patch.object(delivery,'identity',lambda app,root_=None,build=None:core.identity(app,root,build)), \
                self.assertRaisesRegex(ValueError,'run number'):
            delivery.prepare('android',self.output)
        self.mocks['build'].assert_not_called()

    def test_android_bootstrap_names_only_the_version(self):
        for initial,ok in (('0.1.9',True),('0.1.9-3300',False),('0.1.8',False)):
            with self.subTest(initial=initial):
                os.environ['DISTRIBUTION_INITIAL_VERSION']=initial
                out=self.output/('boot-'+initial); out.mkdir()
                with contextlib.redirect_stdout(io.StringIO()):
                    if ok: delivery.prepare('android',out)
                    else:
                        with self.assertRaisesRegex(ValueError,'First delivery requires INITIAL_VERSION equal to the version'): delivery.prepare('android',out)
        # Once a receipt exists, no bootstrap value is needed for later releases.
        del os.environ['DISTRIBUTION_INITIAL_VERSION']
        self.ledger.previous.return_value=release(version='0.1.9',number='3300')
        os.environ['RUN_NUMBER']='3400'
        out=self.output/'later'; out.mkdir()
        with contextlib.redirect_stdout(io.StringIO()): delivery.prepare('android',out)

    def test_ios_and_extension_bootstrap_still_name_version_and_build(self):
        self.mocks['identity'].side_effect=None
        self.mocks['identity'].return_value=release(app='ios',number='10')
        os.environ['DISTRIBUTION_INITIAL_VERSION']='0.1.9'
        with self.assertRaisesRegex(ValueError,'equal to version-build'): delivery.prepare('ios',self.output)

    def extension_setup(self):
        self.mocks['identity'].side_effect = None
        self.mocks['identity'].return_value = release(app='extension', number='0.1.9')
        self.ledger.name='stayflow-distribution-extension'
        os.environ.update(DISTRIBUTION_INITIAL_VERSION='0.1.9-0.1.9', CWS_SERVICE_ACCOUNT_JSON='{}',
                          CWS_PUBLISHER_ID='publisher', CWS_EXTENSION_ID='a'*32)
        def build_extension(app, output, current):
            (output/'extension.zip').write_bytes(b'extension')
            return ['extension.zip']
        self.mocks['build'].side_effect = build_extension
        self.mocks['publish'].return_value = 'uploaded-draft'
        return self.sealed('extension')

    def test_extension_submit_failure_resumes_after_upload_without_rebuilding(self):
        seal=self.extension_setup()
        with patch.object(delivery, 'before_upload') as preflight, \
                patch.object(delivery, 'advance', side_effect=TimeoutError()) as advance:
            with self.assertRaises(TimeoutError):
                self.deliver(seal, 'extension')
            receipt = json.loads(self.values['receipt.json'])
            self.assertEqual(receipt['state'], 'uploaded-draft')
            self.assertEqual(receipt['chrome_item'], 'publishers/publisher/items/'+'a'*32)
            self.ledger.previous.return_value = receipt
            self.mocks['announce'].assert_not_called()
            advance.side_effect = None
            advance.return_value = {'state': 'pending-review'}
            self.assertEqual(self.deliver(seal, 'extension'), {'state': 'pending-review', 'notice': 'published'})
            advance.assert_called_with(self.ledger, receipt)
            preflight.assert_called_once()
        self.assertEqual(self.mocks['build'].call_count, 1)
        self.assertEqual(self.mocks['publish'].call_count, 1)
        # Announced once, after the Web Store holds the build, with the version Chrome serves as the build.
        self.mocks['announce'].assert_called_once_with('extension', receipt)
        self.assertEqual((receipt['version'], receipt['build']), ('0.1.9', '0.1.9'))

    def test_a_submitted_extension_announces_its_sealed_build_once(self):
        seal=self.extension_setup()
        order=[]
        self.ledger.put.side_effect=lambda key,name,data:(order.append(name),self.values.__setitem__(name,data),
                                                          self.stored_under.__setitem__(name,key))
        self.mocks['announce'].side_effect=lambda app,receipt:order.append('announce') or 'published'
        with patch.object(delivery, 'before_upload'), \
                patch.object(delivery, 'advance', side_effect=lambda ledger, receipt: order.append('advance') or
                             {'state': 'pending-review'}):
            result=self.deliver(seal, 'extension')
        self.assertEqual(order[-3:], ['receipt.json', 'advance', 'announce'])
        self.assertEqual(result['notice'], 'published')
        app,receipt=self.mocks['announce'].call_args.args
        self.assertEqual((app, receipt['version'], receipt['build']), ('extension', '0.1.9', '0.1.9'))

    def test_extension_without_publish_token_blocks_before_upload(self):
        seal=self.extension_setup(); del os.environ['APP_RELEASE_PUBLISH_TOKEN']
        with patch.object(delivery, 'before_upload'), patch.object(delivery, 'advance') as advance:
            with self.assertRaisesRegex(ValueError, 'APP_RELEASE_PUBLISH_TOKEN'): self.deliver(seal, 'extension')
            advance.assert_not_called()
        self.mocks['publish'].assert_not_called()

    def test_extension_store_conflict_blocks_before_upload(self):
        seal=self.extension_setup()
        with patch.object(delivery, 'before_upload', side_effect=ValueError('existing submission')), \
                patch.object(delivery, 'advance') as advance:
            with self.assertRaisesRegex(ValueError, 'existing submission'):
                self.deliver(seal, 'extension')
            advance.assert_not_called()
        self.mocks['publish'].assert_not_called()


    def ios_setup(self, note='Ghi chú phát hành'):
        self.mocks['identity'].side_effect = None
        self.mocks['identity'].return_value = release(app='ios', number='10')
        self.ledger.name='stayflow-distribution-ios'
        os.environ.update(DISTRIBUTION_INITIAL_VERSION='0.1.9-10', ASC_KEY_ID='KEY', ASC_ISSUER_ID='issuer', ASC_PRIVATE_KEY='pem',
                          IOS_CERTIFICATE_BASE64='c', IOS_CERTIFICATE_PASSWORD='p', IOS_PROFILE_BASE64='f', IOS_TEAM_ID='t')
        def build_ios(app, output, current):
            (output/'ios.ipa').write_bytes(b'ipa')
            return ['ios.ipa']
        self.mocks['build'].side_effect = build_ios
        self.mocks['publish'].return_value = 'uploaded-processing-pending'
        patcher = patch.object(delivery, 'release_note', return_value=note)
        self.release_note = patcher.start(); self.addCleanup(patcher.stop)
        patcher = patch.object(delivery, 'advance_ios', return_value={'state': 'submitted-for-review', 'notice': 'awaiting-app-store-release'})
        self.advance_ios = patcher.start(); self.addCleanup(patcher.stop)
        return self.sealed('ios')

    def test_ios_is_submitted_to_review_after_its_receipt_and_never_announced_by_the_upload_itself(self):
        seal=self.ios_setup()
        order=[]
        self.ledger.put.side_effect=lambda key,name,data:(order.append(name),self.values.__setitem__(name,data),
                                                          self.stored_under.__setitem__(name,key))
        self.advance_ios.side_effect=lambda ledger,receipt,note:order.append('advance') or {'state':'submitted-for-review'}
        result=self.deliver(seal,'ios')
        self.assertEqual(order[-2:],['receipt.json','advance'])
        ledger,receipt,note=self.advance_ios.call_args.args
        self.assertEqual((receipt['state'],receipt['app'],note),('uploaded-processing-pending','ios','Ghi chú phát hành'))
        self.assertEqual(result['state'],'submitted-for-review')
        self.mocks['announce'].assert_not_called()

    def test_ios_without_a_release_note_stops_before_any_store_call(self):
        seal=self.ios_setup()
        self.release_note.side_effect=ValueError('Release note infrastructure/deployment/distribution/release-notes/0.1.9.txt is missing')
        with self.assertRaisesRegex(ValueError,'release-notes/0.1.9.txt is missing'): self.deliver(seal,'ios')
        self.mocks['publish'].assert_not_called()
        self.advance_ios.assert_not_called()
        self.assertNotIn('upload-attempt.json',self.values)

    def test_ios_rerun_continues_the_app_store_steps_without_uploading_again(self):
        seal=self.ios_setup()
        self.advance_ios.side_effect=RuntimeError('App Store build attachment failed (HTTP 500, UNSPECIFIED)')
        with self.assertRaisesRegex(RuntimeError,'build attachment'): self.deliver(seal,'ios')
        receipt=json.loads(self.values['receipt.json'])
        self.assertEqual(self.mocks['publish'].call_count,1)
        self.ledger.previous.return_value=receipt
        self.advance_ios.side_effect=None
        result=self.deliver(seal,'ios')
        self.assertEqual(result['state'],'submitted-for-review')
        self.assertEqual(self.advance_ios.call_args.args[1],receipt)
        self.assertEqual(self.mocks['publish'].call_count,1)
        self.mocks['announce'].assert_not_called()

    def test_ios_rerun_needs_the_app_store_credentials(self):
        seal=self.ios_setup()
        self.deliver(seal,'ios')
        self.ledger.previous.return_value=json.loads(self.values['receipt.json'])
        del os.environ['ASC_PRIVATE_KEY']
        with self.assertRaisesRegex(ValueError,'ASC_PRIVATE_KEY'): self.deliver(seal,'ios')
        self.assertEqual(self.advance_ios.call_count,1)

    def test_the_ios_fingerprint_is_asked_with_the_version_so_the_note_is_part_of_the_seal(self):
        self.ios_setup()
        self.mocks['source_fingerprint'].assert_called_with('ios','0.1.9')


class ScheduledIosNoticeTests(unittest.TestCase):
    """`run.py notice-plan` / `notice`: the timer that announces an iOS build once Apple has released it."""
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.output=Path(self.folder.name)/'github-output'
        self.env=patch.dict(os.environ,{'GITHUB_REPOSITORY':'PhucBruh/stayflow','GITHUB_API_URL':'https://gitea.test/api/v1',
            'GITHUB_OUTPUT':str(self.output),'DISTRIBUTION_GITEA_TOKEN':'test','DISTRIBUTION_IOS_ENABLED':'true',
            'ASC_KEY_ID':'KEY','ASC_ISSUER_ID':'issuer','ASC_PRIVATE_KEY':'pem','APP_RELEASE_PUBLISH_TOKEN':'publish-token',
            'DISTRIBUTION_API_ORIGIN':'https://api.test'},clear=True)
        self.env.start(); self.addCleanup(self.env.stop)
        self.ledger=Mock(name='ledger')
        mocks={}
        for name,kw in (('Api',dict(return_value=Mock())),('Ledger',dict(return_value=self.ledger)),('pending_notice',dict()),
                        ('publish_notice',dict(return_value={'state':'released','notice':'published'}))):
            patcher=patch.object(delivery,name,**kw); mocks[name]=patcher.start(); self.addCleanup(patcher.stop)
        self.pending,self.publish=mocks['pending_notice'],mocks['publish_notice']

    def output_text(self):
        return self.output.read_text() if self.output.exists() else ''

    def test_nothing_pending_is_a_green_no_op_that_reads_the_ledger_only(self):
        self.pending.return_value=None
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(delivery.notice_plan()['state'],'nothing-pending')
            self.assertEqual(delivery.notice()['state'],'nothing-pending')
        self.assertEqual(self.output_text(),'pending=false\n')
        self.publish.assert_not_called()
        self.ledger.put.assert_not_called()

    def test_a_switched_off_lane_does_not_even_read_the_ledger(self):
        for value in (None,'','false','TRUE','1'):
            with self.subTest(value=value):
                os.environ.pop('DISTRIBUTION_IOS_ENABLED',None)
                if value is not None: os.environ['DISTRIBUTION_IOS_ENABLED']=value
                self.output.unlink(missing_ok=True)
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(delivery.notice_plan()['state'],'disabled')
                    self.assertEqual(delivery.notice()['state'],'disabled')
                self.assertEqual(self.output_text(),'pending=false\n')
        self.pending.assert_not_called()
        self.publish.assert_not_called()

    def test_a_submitted_build_without_its_notice_is_published_once(self):
        receipt={'app':'ios','key':'0.1.13-14','version':'0.1.13','build':'14'}
        self.pending.return_value=receipt
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(delivery.notice_plan()['state'],'pending')
            result=delivery.notice()
        self.assertEqual(self.output_text(),'pending=true\n')
        self.publish.assert_called_once_with(self.ledger,receipt)
        self.assertEqual((result['state'],result['notice']),('released','published'))
        # Once the notice evidence exists the ledger has nothing pending, so the next tick does nothing.
        self.pending.return_value=None
        self.publish.reset_mock()
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(delivery.notice()['state'],'nothing-pending')
        self.publish.assert_not_called()

    def test_a_version_apple_rejected_turns_the_run_red_with_the_state(self):
        self.pending.return_value={'app':'ios','key':'0.1.13-14','version':'0.1.13','build':'14'}
        self.publish.side_effect=ValueError('App Store version 0.1.13 is REJECTED: it needs the developer in App Store Connect')
        with self.assertRaisesRegex(ValueError,'REJECTED'): delivery.notice()

    def test_the_notice_needs_the_store_credentials_only_when_something_is_pending(self):
        del os.environ['ASC_PRIVATE_KEY']
        self.pending.return_value=None
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(delivery.notice()['state'],'nothing-pending')
        self.pending.return_value={'app':'ios','key':'0.1.13-14','version':'0.1.13','build':'14'}
        with self.assertRaisesRegex(ValueError,'ASC_PRIVATE_KEY'): delivery.notice()
        self.publish.assert_not_called()

    def test_another_repository_is_refused(self):
        os.environ['GITHUB_REPOSITORY']='someone/else'
        with self.assertRaisesRegex(ValueError,'Unexpected repository'): delivery.notice_plan()

    def test_the_commands_take_no_app_and_report_under_their_own_folder(self):
        for command in ('notice-plan','notice'):
            with self.subTest(command=command), patch.object(sys,'argv',['run.py',command]), \
                    patch.object(delivery,'notice_plan' if command=='notice-plan' else 'notice',return_value={'app':'ios-notice','state':'nothing-pending'}), \
                    contextlib.redirect_stdout(io.StringIO()):
                cwd=os.getcwd(); os.chdir(self.folder.name)
                try:
                    delivery.main()
                    self.assertEqual(json.loads((Path('distribution-results')/'ios-notice'/'result.json').read_text())['state'],'nothing-pending')
                finally:
                    os.chdir(cwd)
                    shutil.rmtree(Path(self.folder.name)/'distribution-results')
        with patch.object(sys,'argv',['run.py','notice','ios']), self.assertRaises(SystemExit):
            with contextlib.redirect_stderr(io.StringIO()): delivery.main()


class GiteaReleaseTests(unittest.TestCase):
    def setUp(self):
        self.sha='a'*40
        self.env=patch.dict(os.environ, {'GITHUB_REF':'refs/heads/main','GITHUB_SHA':self.sha,
            'GITHUB_REPOSITORY':'PhucBruh/stayflow','GITHUB_API_URL':'https://gitea.test/api/v1',
            'DISTRIBUTION_GITEA_TOKEN':'reader','GITEA_RELEASE_TOKEN':'writer'}, clear=True)
        self.env.start(); self.addCleanup(self.env.stop)
        self.files={'extension':{'extension.zip':b'zip'},'android':{'android.aab':b'aab','android.apk':b'apk'},
                    'ios':{'ios.ipa':b'ipa'}}

    def seal(self, ios=True):
        apps={}
        for app,files in self.files.items():
            manifest=core.encode({'key':'0.1.9-13','files':{n:hashlib.sha256(v).hexdigest() for n,v in files.items()}})
            apps[app]={'app':app,'key':'0.1.9-13','version':'0.1.9','build':'13','ledger':f'stayflow-distribution-{app}/0.1.9-13',
                       'manifest_sha256':hashlib.sha256(manifest).hexdigest(),
                       'files':{n:hashlib.sha256(v).hexdigest() for n,v in files.items()}}
        if not ios: apps['ios']=None
        return {'schema':1,'tree':self.sha,'version':'0.1.9','prod_tag':'v0.1.9-prod.1','apps':apps,
                'warnings':[] if ios else ['IPA build failure; sealed without IPA']}

    def ledgers(self):
        def make(api,owner,app):
            ledger=Mock()
            files=dict(self.files[app])
            files['manifest.json']=core.encode({'key':'0.1.9-13','files':{n:hashlib.sha256(v).hexdigest() for n,v in self.files[app].items()}})
            ledger.read.side_effect=lambda key,name:files.get(name)
            return ledger
        return make

    def test_assets_are_the_sealed_bytes_with_documented_names(self):
        with patch.object(delivery,'Ledger',side_effect=self.ledgers()):
            files,warnings=delivery.release_assets(Mock(),'PhucBruh',self.seal())
        self.assertEqual(warnings,[])
        self.assertEqual(sorted(files),['SHA256SUMS','stayflow-extension-v0.1.9.zip','stayflow-v0.1.9.aab',
                                        'stayflow-v0.1.9.apk','stayflow-v0.1.9.ipa'])
        self.assertEqual(files['stayflow-v0.1.9.aab'],b'aab')
        self.assertIn(hashlib.sha256(b'ipa').hexdigest()+'  stayflow-v0.1.9.ipa', files['SHA256SUMS'].decode())

    def test_missing_ipa_warns_that_the_release_is_incomplete(self):
        with patch.object(delivery,'Ledger',side_effect=self.ledgers()):
            files,warnings=delivery.release_assets(Mock(),'PhucBruh',self.seal(ios=False))
        self.assertNotIn('stayflow-v0.1.9.ipa',files)
        self.assertEqual(len(warnings),1)

    def test_altered_ledger_file_blocks_the_release(self):
        self.files['android']['android.apk']=b'apk'
        seal=self.seal(); self.files['android']['android.apk']=b'tampered'
        with patch.object(delivery,'Ledger',side_effect=self.ledgers()), self.assertRaisesRegex(ValueError,'altered'):
            delivery.release_assets(Mock(),'PhucBruh',seal)

    def test_release_download_stays_on_the_gitea_origin(self):
        with self.assertRaisesRegex(ValueError,'origin'):
            delivery.download('https://gitea.test/api/v1','https://evil.test/file','writer')


class ConsoleBuildConfigurationTests(unittest.TestCase):
    def test_missing_or_invalid_console_stops_before_install_for_every_artifact(self):
        for app, prefix in [('extension', 'WXT'), ('android', 'EXPO_PUBLIC'), ('ios', 'EXPO_PUBLIC')]:
            for value in [None, '', '   ', 'http://console.test/console', 'https://user:secret@console.test', 'https://console.test?x=1']:
                with self.subTest(app=app, value=value):
                    config = {prefix + '_API_BASE_URL': 'https://api.test'}
                    if value is not None:
                        config[prefix + '_CONSOLE_URL'] = value
                    with patch.dict(os.environ, {'DISTRIBUTION_API_ORIGIN': 'https://api.test',
                                                 'DISTRIBUTION_BUILD_ENV_JSON': json.dumps(config)}), patch.object(build, 'run') as execute:
                        with self.assertRaisesRegex(ValueError, prefix + '_CONSOLE_URL'):
                            build.build(app, Path('/unused'), {})
                        execute.assert_not_called()

    def test_independent_console_is_allowed_and_forwarded_to_the_compiler(self):
        class StopBeforeInstall(Exception):
            pass
        for app, prefix in [('extension', 'WXT'), ('android', 'EXPO_PUBLIC'), ('ios', 'EXPO_PUBLIC')]:
            config = {prefix + '_API_BASE_URL': 'https://api.test:14001',
                      prefix + '_CONSOLE_URL': 'https://console.test:14003/custom',
                      **({} if app == 'extension' else {
                          'STAYFLOW_RELEASE_KEYSTORE_BASE64': 'fixture',
                          'STAYFLOW_RELEASE_PROPERTIES_BASE64': 'fixture',
                          'GOOGLE_SERVICES_JSON_BASE64': 'fixture',
                          'GOOGLE_SERVICES_PLIST_BASE64': 'fixture',
                      })}
            with self.subTest(app=app), patch.dict(os.environ, {
                'DISTRIBUTION_API_ORIGIN': 'https://api.test:14001', 'BUNDLETOOL_JAR': '/fixture',
                'DISTRIBUTION_BUILD_ENV_JSON': json.dumps(config),
            }), patch.object(build, 'run', side_effect=StopBeforeInstall) as execute:
                with self.assertRaises(StopBeforeInstall):
                    build.build(app, Path('/unused'), {})
                self.assertEqual(execute.call_args.args[2][prefix + '_CONSOLE_URL'], 'https://console.test:14003/custom')


if __name__ == '__main__':
    unittest.main()
