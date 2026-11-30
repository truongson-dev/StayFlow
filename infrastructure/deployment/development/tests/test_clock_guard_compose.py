"""The backend refuses a dev clock offset outside development/staging; the development Compose file must pin its deployment marker."""
from pathlib import Path
import unittest

import yaml


REPO = Path(__file__).resolve().parents[4]
COMPOSE = REPO / 'infrastructure/deployment/development/docker-compose.yml'


class ClockGuardComposeTests(unittest.TestCase):
    def test_development_pins_the_admin_network_off(self):
        # Development has no edge proxy that marks the admin network; the backend allows this outside production only.
        backend = yaml.safe_load(COMPOSE.read_text())['services']['backend']['environment']
        self.assertEqual(backend['ADMIN_NETWORK_ENFORCED'], 'false')

    def test_development_compose_pins_its_marker_and_blanks_the_offset(self):
        backend = yaml.safe_load(COMPOSE.read_text())['services']['backend']
        # The explicit environment overrides the shared env file, so neither value can come from it.
        self.assertIn('env_file', backend)
        self.assertEqual(backend['environment']['STAYFLOW_DEPLOYMENT_ENVIRONMENT'], 'development')
        self.assertEqual(backend['environment']['STAYFLOW_DEV_CLOCK_OFFSET'], '')


if __name__ == '__main__':
    unittest.main()
