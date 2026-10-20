import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { acquireLocalDeviceLease } from './local-device-lease.mjs';
await acquireLocalDeviceLease();
const frontend = fileURLToPath(new URL('../../..', import.meta.url));
process.env.MOBILE_E2E_REPORTS ||=
  frontend + '/test-results/mobile-waydroid/' + new Date().toISOString().replaceAll(':', '-') + '-' + process.pid;
let child;
let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    interrupted = true;
    child?.kill(signal);
  });
let failed = false;
const results = [];
for (const locale of ['vi']) {
  if (interrupted) break;
  child = spawn(process.execPath, ['tooling/verification/run-headless-live.mjs', '--mobile'], {
    cwd: frontend,
    stdio: 'inherit',
    env: { ...process.env, FE_HEADLESS_PORT: '18781', MOBILE_E2E_LOCALE: locale },
  });
  const status = await new Promise((done) => {
    child.once('error', () => done(1));
    child.once('exit', (code) => done(code ?? 1));
  });
  results.push({ locale, status });
  failed ||= status !== 0;
}
mkdirSync(process.env.MOBILE_E2E_REPORTS, { recursive: true, mode: 0o700 });
writeFileSync(
  process.env.MOBILE_E2E_REPORTS + '/matrix.json',
  JSON.stringify({ results, interrupted, passed: !failed && !interrupted && results.length === 1 }, null, 2) + '\n',
  { mode: 0o600 },
);
process.exitCode = failed || interrupted ? 1 : 0;
