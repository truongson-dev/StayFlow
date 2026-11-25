"""Opt-in PostgreSQL bootstrap test; uses only its own disposable container and data."""
import concurrent.futures
from pathlib import Path
import subprocess
import tempfile
import time
import uuid


REPO = Path(__file__).resolve().parents[4]
SEED = REPO/'backend/src/main/resources/db/seeds/V0_1_17__seed_dev_test_data.sql'
MIGRATION_DIR = REPO/'backend/src/main/resources/db/migration'


def version(path):
    """Flyway order: V0_1_10__x.sql sorts after V0_1_2__x.sql, so compare the numeric parts."""
    return tuple(int(part) for part in path.name[1:].split('__', 1)[0].split('_'))


# The seed targets the latest schema, exactly as the application applies it, so every shipped migration runs first.
MIGRATIONS = sorted(MIGRATION_DIR.glob('V*.sql'), key=version)
ASSERTIONS = REPO/'backend/src/test/resources/db/verify_v0_1_0_dev_seed.sql'


def main():
    name = 'stayflow-seed-test-' + uuid.uuid4().hex[:12]

    def docker(*args, input=None, check=True):
        result = subprocess.run(['docker', *args], input=input, text=True, capture_output=True, timeout=120)
        if check and result.returncode:
            raise RuntimeError(result.stderr[-4000:])
        return result

    def sql(query):
        return docker('exec', '-i', name, 'psql', '-X', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', input=query).stdout.strip()

    def bootstrap():
        return docker('exec', name, 'psql', '-X', '-U', 'postgres', '-f', '/seed/bootstrap.psql', check=False)

    with tempfile.TemporaryDirectory(prefix='stayflow-seed-test-') as directory:
        fixture = Path(directory)/'development.sql'
        source = SEED.read_text()
        # Failure after all inserts must roll back all hotel data and leave no completion marker.
        fixture.write_text(source.replace('\nCOMMIT;', '\nSELECT 1/0;\nCOMMIT;'))
        try:
            docker('run', '-d', '--pull=never', '--name', name,
                   '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
                   '--mount', f'type=bind,source={fixture},target=/seed/development.sql,readonly',
                   '--mount', f'type=bind,source={REPO}/infrastructure/deployment/development/seed.psql,target=/seed/bootstrap.psql,readonly',
                   'postgres:16.14-alpine')
            for _ in range(60):
                if docker('exec', name, 'pg_isready', '-U', 'postgres', check=False).returncode == 0:
                    break
                time.sleep(0.5)
            else:
                raise RuntimeError('Disposable PostgreSQL did not become ready')
            # Bootstrap the latest schema in Flyway version order; the fixture seed stays separate.
            for migration in MIGRATIONS:
                sql('BEGIN;\n' + migration.read_text() + '\nCOMMIT;')
            assert bootstrap().returncode != 0
            # Later migrations ship the Apple review hotel; only the development hotels belong to this seed.
            assert sql("select count(*) from accommodations where id like 'dev-hotel-%';") == '0'
            assert sql('select count(*) from stayflow_development.seed_runs;') == '0'
            print('PASS: failed seed rolls back data and never marks completion.', flush=True)

            fixture.write_text(source)
            with concurrent.futures.ThreadPoolExecutor() as pool:
                results = list(pool.map(lambda _: bootstrap(), range(2)))
            assert all(result.returncode == 0 for result in results), [result.stderr for result in results]
            assert sum('Development hotel data initialized.' in result.stdout for result in results) == 1
            assert sql('select count(*) from stayflow_development.seed_runs;') == '1'
            sql(ASSERTIONS.read_text())
            print('PASS: concurrent retry initializes once and all seed business assertions pass.', flush=True)

            sql("update accommodations set name='Developer changes' where id='dev-hotel-a'; "
                "delete from vouchers where id='dev-voucher-a-opening2026';")
            assert bootstrap().returncode == 0
            assert sql("select name from accommodations where id='dev-hotel-a';") == 'Developer changes'
            assert sql("select count(*) from vouchers where id='dev-voucher-a-opening2026';") == '0'
            print('PASS: repeated bootstrap preserves edits and deleted rows.', flush=True)

            # A database marked by the retired operational seed is preserved, never half-converted.
            sql("update stayflow_development.seed_runs set name='hotel-operations-v1';")
            legacy = bootstrap()
            assert legacy.returncode == 0 and 'retired operational fixtures' in legacy.stdout
            assert sql("select count(*) from vouchers where id='dev-voucher-a-opening2026';") == '0'
            assert sql('select name from stayflow_development.seed_runs;') == 'hotel-operations-v1'
            print('PASS: a legacy-seeded database is preserved and points to a reset.', flush=True)
        finally:
            docker('rm', '-fv', name, check=False)


if __name__ == '__main__':
    main()
