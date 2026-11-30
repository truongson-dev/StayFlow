"""The backend refuses a dev clock offset outside development/staging; the production Compose files must pin their marker."""
from pathlib import Path
import unittest

import yaml


REPO = Path(__file__).resolve().parents[4]
PRODUCTION = REPO / 'infrastructure/deployment/production'
APP = PRODUCTION / 'backend/docker-compose.app.yml'


class ProductionClockGuardTests(unittest.TestCase):
    def test_marker_is_a_literal_and_no_offset_is_ever_set(self):
        text = APP.read_text()
        self.assertNotIn('STAYFLOW_DEV_CLOCK_OFFSET', text)
        self.assertIn('STAYFLOW_DEPLOYMENT_ENVIRONMENT: production\n', text)
        backend = yaml.safe_load(text)['services']['backend']['environment']
        self.assertEqual(backend['STAYFLOW_DEPLOYMENT_ENVIRONMENT'], 'production')

    def test_switches_off_swagger_ui_and_the_openapi_document(self):
        backend = yaml.safe_load(APP.read_text())['services']['backend']['environment']
        self.assertEqual(backend['SPRINGDOC_API_DOCS_ENABLED'], 'false')
        self.assertEqual(backend['SPRINGDOC_SWAGGER_UI_ENABLED'], 'false')

    def test_every_backend_service_is_pinned(self):
        for path in PRODUCTION.rglob('*.yml'):
            text = path.read_text()
            self.assertNotIn('STAYFLOW_DEV_CLOCK_OFFSET', text, str(path))
            services = (yaml.safe_load(text) or {}).get('services', {})
            if 'backend' in services:
                self.assertEqual(path, APP)

    def test_backend_requires_the_admin_edge_secret_and_the_admin_console(self):
        service = yaml.safe_load(APP.read_text())['services']['backend']
        # The marker lives in the blue/green state file shared with nginx: Compose refuses to start a color without it.
        self.assertTrue(service['environment']['ADMIN_EDGE_SECRET'].startswith('${ADMIN_EDGE_SECRET:?'))
        # The Admin console URL comes from the shared backend env file; the backend has no default, so a color without
        # it never starts and never becomes ready.
        self.assertNotIn('SUPPORT_ADMIN_CONSOLE_URL', service['environment'])
        self.assertEqual(service['env_file'], ['${BACKEND_ENV_FILE:?BACKEND_ENV_FILE missing}'])
        mail = (REPO/'backend/src/main/resources/mail.properties').read_text()
        self.assertIn('mail.admin-console-url=${SUPPORT_ADMIN_CONSOLE_URL}\n', mail)

    def test_enforces_the_admin_network_unless_the_host_breaks_the_glass(self):
        backend = yaml.safe_load(APP.read_text())['services']['backend']['environment']
        # Unset or empty means enforced; only the host's own env file can turn it off.
        self.assertEqual(backend['ADMIN_NETWORK_ENFORCED'], '${ADMIN_NETWORK_ENFORCED:-true}')


if __name__ == '__main__':
    unittest.main()
