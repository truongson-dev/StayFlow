"""The backend refuses a dev clock offset outside development/staging; the staging Compose file must pin its marker."""
from pathlib import Path
import unittest

import yaml


REPO = Path(__file__).resolve().parents[4]
STAGING = REPO / 'infrastructure/deployment/staging'
BACKEND = STAGING / 'docker-compose.backend.yml'


class StagingClockGuardTests(unittest.TestCase):
    def test_marker_is_a_literal(self):
        text = BACKEND.read_text()
        self.assertIn('STAYFLOW_DEPLOYMENT_ENVIRONMENT: staging\n', text)
        backend = yaml.safe_load(text)['services']['backend']['environment']
        self.assertEqual(backend['STAYFLOW_DEPLOYMENT_ENVIRONMENT'], 'staging')

    def test_every_backend_service_is_pinned(self):
        for path in STAGING.rglob('*.yml'):
            services = (yaml.safe_load(path.read_text()) or {}).get('services', {})
            if 'backend' in services:
                self.assertEqual(path, BACKEND)

    def test_offset_and_all_deliveries_follow_the_script_setting(self):
        backend = yaml.safe_load(BACKEND.read_text())['services']['backend']
        self.assertEqual(backend['environment']['STAYFLOW_DEV_CLOCK_OFFSET'], '${STAGING_CLOCK_OFFSET:-}')
        for key in ('FCM_ENABLED', 'DIFLOW_ENABLED', 'NOTIFICATION_GUEST_WEB_PUSH_ENABLED'):
            self.assertEqual(backend['environment'][key], '${STAGING_DELIVERY_ENABLED:-true}')

    def test_enforces_the_admin_network_like_production(self):
        # The staging gateway's admin port (:84) sets the marker that the backend checks, so the gate is real there.
        backend = yaml.safe_load(BACKEND.read_text())['services']['backend']
        self.assertEqual(backend['environment']['ADMIN_NETWORK_ENFORCED'], 'true')
        self.assertEqual(backend['environment']['ADMIN_EDGE_SECRET'], '${ADMIN_EDGE_SECRET:?}')


if __name__ == '__main__':
    unittest.main()
