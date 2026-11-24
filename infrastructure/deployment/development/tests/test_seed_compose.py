"""The seed dependency must live in native Compose, independent of the lifecycle helper."""
from pathlib import Path
import unittest

import yaml


REPO = Path(__file__).resolve().parents[4]
COMPOSE = REPO / 'infrastructure/deployment/development/docker-compose.yml'


class SeedComposeTests(unittest.TestCase):
    def test_migration_seed_ingress_order(self):
        services = yaml.safe_load(COMPOSE.read_text())['services']
        seed = services['seed']
        self.assertEqual(seed['depends_on']['backend']['condition'], 'service_healthy')
        self.assertEqual(services['nginx']['depends_on']['seed']['condition'], 'service_completed_successfully')
        self.assertEqual(seed['restart'], 'no')
        self.assertEqual(seed['entrypoint'], ['psql'])
        self.assertIn('--set=ON_ERROR_STOP=1', seed['command'])
        self.assertEqual(seed['environment']['PGPASSWORD'], services['postgres']['environment']['POSTGRES_PASSWORD'])
        for mount in seed['volumes']:
            self.assertTrue((COMPOSE.parent/mount['source']).is_file())
            self.assertTrue(mount['read_only'])
            self.assertFalse(mount['bind']['create_host_path'])

    def test_production_and_staging_do_not_run_dev_seed(self):
        for environment in ['production', 'staging']:
            for path in (REPO/'infrastructure'/'deployment'/environment).rglob('*.yml'):
                services = yaml.safe_load(path.read_text()).get('services', {})
                self.assertNotIn('seed', services, str(path))


if __name__ == '__main__':
    unittest.main()
