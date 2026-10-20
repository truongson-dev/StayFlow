import { spawnSync } from 'node:child_process';

const required = [
  'FE_AUTH_TEST_URL',
  'FE_AUTH_OWNER_EMAIL',
  'FE_AUTH_OWNER_PASSWORD',
  'FE_AUTH_STAFF_EMAIL',
  'FE_AUTH_STAFF_PASSWORD',
  'FE_AUTH_ACCOMMODATION_ID',
  // Every account signs in with an emailed OTP read from the disposable mail sink.
  'FE_HEADLESS_MAIL_URL',
  'FE_HEADLESS_DB_CONTAINER',
];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`Live auth verification requires a disposable BE, mail sink and environment: ${missing.join(', ')}`);
  process.exit(1);
}
const result = spawnSync('pnpm', ['exec', 'vitest', 'run', 'tooling/verification/auth-live.test.ts'], {
  stdio: 'inherit',
});
if (result.error) console.error('Unable to start live auth verification');
process.exit(result.status ?? 1);
