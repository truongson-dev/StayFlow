"""One private dev file, backend-only projection and fail-closed AI opt-in."""
import json
import os
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
from compose import private_environment, generated_config, new_secrets, PORT_KEYS
from test_lifecycle import template

REPO = Path(__file__).resolve().parents[4]
COMPOSE = REPO / 'infrastructure/deployment/development/docker-compose.yml'


class AiEnvironmentTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.record = {'worktree': str(self.root)}

    def private(self, content):
        path = self.root / '.env.dev'
        path.write_text(content)
        path.chmod(0o600)
        return path

    def test_absent_private_file_disables_both_features_and_does_not_load_legacy_file(self):
        for name in ['.env.ai.local', '.env.chatbot.local']:
            (self.root / name).write_text('CHATBOT_ENABLED=true\nOPENROUTER_API_KEY=fixture-only\n')
        result = private_environment(self.record)
        self.assertEqual(result['CHATBOT_ENABLED'], 'false')
        self.assertEqual(result['PMS_AUTOMATION_ENABLED'], 'false')
        self.assertEqual(result['OPENROUTER_API_KEY'], '')

    def test_pms_only_needs_one_common_key_and_no_chatbot_encryption_key(self):
        self.private('PMS_AUTOMATION_ENABLED=true\nOPENROUTER_API_KEY=fixture-only\nPMS_AUTOMATION_JEV_MODEL=jev-latest\n')
        result = private_environment(self.record)
        self.assertEqual(result['PMS_AUTOMATION_ENABLED'], 'true')
        self.assertEqual(result['OPENROUTER_API_KEY'], 'fixture-only')
        self.assertEqual(result['OPENROUTER_BASE_URL'], 'https://openrouter.ai/api/v1')

    def test_both_features_share_key_but_chatbot_still_needs_encryption(self):
        self.private('CHATBOT_ENABLED=true\nPMS_AUTOMATION_ENABLED=true\nOPENROUTER_API_KEY=fixture-only\n')
        with self.assertRaisesRegex(RuntimeError, 'encryption'):
            private_environment(self.record)
        self.private('CHATBOT_ENABLED=true\nPMS_AUTOMATION_ENABLED=true\nOPENROUTER_API_KEY=fixture-only\nCHATBOT_ENCRYPTION_KEY=fixture-only\n')
        self.assertEqual(private_environment(self.record)['CHATBOT_ENABLED'], 'true')

    def test_missing_common_key_and_legacy_key_fields_are_refused(self):
        for text in ['PMS_AUTOMATION_ENABLED=true\n', 'CHATBOT_API_KEY=fixture-only\n']:
            self.private(text)
            with self.assertRaises(RuntimeError):
                private_environment(self.record)

    def test_public_permissions_and_symlinks_are_refused(self):
        path = self.private('OPENROUTER_API_KEY=fixture-only\n')
        path.chmod(0o644)
        with self.assertRaises(RuntimeError):
            private_environment(self.record)
        path.rename(self.root / 'source')
        path.symlink_to(self.root / 'source')
        with self.assertRaises(RuntimeError):
            private_environment(self.record)

    def test_complete_template_and_non_ai_runtime_overrides_are_accepted(self):
        self.private((REPO / '.env.example').read_text())
        values = private_environment(self.record)
        self.assertEqual(values['PMS_AUTOMATION_ENABLED'], 'false')
        self.assertEqual(values['OPENROUTER_API_KEY'], '')
        self.assertEqual(values['DIFLOW_ENABLED'], 'false')
        self.private('EINVOICE_DATA_PROTECTION_KEY_ID=local-id\nDIFLOW_DISPATCH_CONCURRENCY=2\n')
        values = private_environment(self.record)
        self.assertEqual(values['EINVOICE_DATA_PROTECTION_KEY_ID'], 'local-id')
        self.assertEqual(values['DIFLOW_DISPATCH_CONCURRENCY'], '2')

    def test_unknown_duplicate_and_malformed_fields_fail_without_echoing_input(self):
        for content in ['NEXT_PUBLIC_SECRET=private-value', 'TYPO_SECRET=private-value',
                        'OPENROUTER_API_KEY=private-value\nOPENROUTER_API_KEY=duplicate',
                        'private-value', 'OPENROUTER_API_KEY="private-value']:
            with self.subTest(content=content):
                self.private(content)
                with self.assertRaises(RuntimeError) as error:
                    private_environment(self.record)
                self.assertNotIn('private-value', str(error.exception))

    def test_flags_require_explicit_boolean_and_enabled_features_require_nonblank_key(self):
        for feature in ['CHATBOT_ENABLED', 'PMS_AUTOMATION_ENABLED']:
            for value in ['TRUE', 'yes', '1', '']:
                self.private(f'{feature}={value}\n')
                with self.assertRaisesRegex(RuntimeError, 'true or false'):
                    private_environment(self.record)
            for key in ['', '   ']:
                self.private(f'{feature}=true\nOPENROUTER_API_KEY="{key}"\n')
                with self.assertRaisesRegex(RuntimeError, 'OpenRouter'):
                    private_environment(self.record)

    def test_quoted_values_are_literal_without_shell_or_variable_expansion(self):
        self.private("OPENROUTER_API_KEY='fixture-$VAR-$(false)'\nPMS_AUTOMATION_ENABLED=\"true\"\n")
        self.assertEqual(private_environment(self.record)['OPENROUTER_API_KEY'], 'fixture-$VAR-$(false)')

    def test_exact_owner_only_mode_is_required(self):
        path = self.private('')
        for mode in [0o400, 0o640, 0o644, 0o700, 0o1600]:
            path.chmod(mode)
            with self.assertRaisesRegex(RuntimeError, '0600'):
                private_environment(self.record)

    def test_other_owner_is_refused_before_reading(self):
        self.private('')
        info = SimpleNamespace(st_mode=0o100600, st_uid=os.getuid() + 1, st_nlink=1)
        with patch('compose.os.fstat', return_value=info), self.assertRaisesRegex(RuntimeError, 'owned'):
            private_environment(self.record)

    def test_dangling_symlink_is_refused(self):
        (self.root / '.env.dev').symlink_to(self.root / 'missing')
        with self.assertRaisesRegex(RuntimeError, 'no symlink'):
            private_environment(self.record)

    def test_nonregular_files_and_hard_links_are_refused(self):
        path = self.root / '.env.dev'
        os.mkfifo(path, 0o600)
        with self.assertRaisesRegex(RuntimeError, '0600'):
            private_environment(self.record)
        path.unlink()
        path.mkdir(mode=0o700)
        with self.assertRaises(RuntimeError):
            private_environment(self.record)
        path.rmdir()
        self.private('')
        os.link(path, self.root / 'other-worktree-env')
        with self.assertRaisesRegex(RuntimeError, 'hard link'):
            private_environment(self.record)

    def config(self, base=None):
        self.record.update(project='fixture-instance', instance='fixture', created='fixture', secrets=new_secrets(),
                           ports={key: 22000 + i for i, key in enumerate(PORT_KEYS)})
        return generated_config(base or template(), self.record)

    def test_private_values_reach_only_backend_runtime_and_preserve_instance_guards(self):
        self.private('PMS_AUTOMATION_ENABLED=true\nOPENROUTER_API_KEY=fixture-provider-only\n'
                     'EINVOICE_DATA_PROTECTION_KEY=fixture-invoice-only\n'
                     'GUEST_DATA_PROTECTION_KEY=fixture-guest-only\n'
                     'DIFLOW_ENABLED=true\nDIFLOW_ACCESS_TOKEN=fixture-diflow-only\n')
        with patch.dict(os.environ, {'STAYFLOW_DEV_EXTERNAL_PROVIDERS': '', 'STAYFLOW_DEV_DIFLOW': ''}):
            config = self.config()
        backend = config['services']['backend']['environment']
        self.assertEqual(backend['OPENROUTER_API_KEY'], 'fixture-provider-only')
        self.assertEqual(backend['EINVOICE_DATA_PROTECTION_KEY'], 'fixture-invoice-only')
        self.assertEqual(backend['GUEST_DATA_PROTECTION_KEY'], self.record['secrets']['guest_data'])
        self.assertEqual(backend['DIFLOW_ENABLED'], 'false')
        self.assertEqual(backend['DIFLOW_ACCESS_TOKEN'], '')
        self.assertEqual(backend['STAYFLOW_DEPLOYMENT_ENVIRONMENT'], 'development')
        del config['services']['backend']['environment']
        serialized = json.dumps(config)
        self.assertNotIn('fixture-provider-only', serialized)
        self.assertNotIn('fixture-invoice-only', serialized)
        self.assertNotIn('.env.dev', serialized)
        with patch.dict(os.environ, {'STAYFLOW_DEV_DIFLOW': '1'}):
            backend = self.config()['services']['backend']['environment']
        self.assertEqual(backend['DIFLOW_ACCESS_TOKEN'], 'fixture-diflow-only')

    def test_absent_or_non_ai_only_file_blanks_shared_and_ambient_ai_credentials(self):
        base = template()
        shared = {'OPENROUTER_API_KEY': 'shared-provider', 'CHATBOT_ENCRYPTION_KEY': 'shared-encryption',
                  'OPENROUTER_BASE_URL': 'https://shared.invalid', 'CHATBOT_ENABLED': 'true',
                  'PMS_AUTOMATION_ENABLED': 'true'}
        base['services']['backend']['environment'].update(shared)
        for content in [None, 'DIFLOW_ENABLED=false\n']:
            if content is not None:
                self.private(content)
            with patch.dict(os.environ, shared):
                backend = self.config(base)['services']['backend']['environment']
            self.assertEqual(backend['OPENROUTER_API_KEY'], '')
            self.assertEqual(backend['CHATBOT_ENCRYPTION_KEY'], '')
            self.assertEqual(backend['CHATBOT_ENABLED'], 'false')
            self.assertEqual(backend['PMS_AUTOMATION_ENABLED'], 'false')
            self.assertEqual(backend['OPENROUTER_BASE_URL'], 'https://openrouter.ai/api/v1')

    def test_another_worktree_never_inherits_this_worktrees_key(self):
        self.private('PMS_AUTOMATION_ENABLED=true\nOPENROUTER_API_KEY=fixture-only\n')
        other = self.root / 'other-worktree'
        other.mkdir()
        with patch.dict(os.environ, {'OPENROUTER_API_KEY': 'ambient-key'}):
            self.assertEqual(private_environment({'worktree': str(other)})['OPENROUTER_API_KEY'], '')
        self.assertEqual(private_environment(self.record)['OPENROUTER_API_KEY'], 'fixture-only')

    def test_removing_private_file_disables_ai_on_next_generation(self):
        path = self.private('PMS_AUTOMATION_ENABLED=true\nOPENROUTER_API_KEY=fixture-only\n')
        first = self.config()
        path.unlink()
        backend = self.config(first)['services']['backend']['environment']
        self.assertEqual(backend['PMS_AUTOMATION_ENABLED'], 'false')
        self.assertEqual(backend['OPENROUTER_API_KEY'], '')

    def test_native_compose_pins_ai_off_and_blank_and_build_contexts_exclude_root_env(self):
        services = yaml.safe_load(COMPOSE.read_text())['services']
        backend = services['backend']['environment']
        for key in ['CHATBOT_ENABLED', 'PMS_AUTOMATION_ENABLED']:
            self.assertEqual(backend[key], 'false')
        for key in ['OPENROUTER_API_KEY', 'CHATBOT_ENCRYPTION_KEY']:
            self.assertEqual(backend[key], '')
        for service in services.values():
            if 'build' in service:
                context = (COMPOSE.parent / service['build']['context']).resolve()
                self.assertFalse((REPO / '.env.dev').is_relative_to(context))
        for path in ['.dockerignore', 'frontend/.dockerignore', 'backend/Dockerfile.dev.dockerignore']:
            self.assertTrue(any(line in ('**/.env.*', '**/.env*') for line in (REPO / path).read_text().splitlines()))


if __name__ == '__main__':
    unittest.main()
