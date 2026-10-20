// Manual CI-equivalent Android gate. Host Waydroid lifecycle is managed by the caller.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { acquireLocalDeviceLease } from './local-device-lease.mjs';
await acquireLocalDeviceLease();
const frontend = fileURLToPath(new URL('../../..', import.meta.url));
process.env.MOBILE_E2E_REPORTS ||=
  frontend + '/test-results/mobile-waydroid/' + new Date().toISOString().replaceAll(':', '-') + '-' + process.pid;
const host = process.env.MOBILE_E2E_HOST || 'srv-diid';
const device = process.env.MOBILE_E2E_DEVICE;
if (!/^[a-zA-Z0-9_.-]+$/.test(host) || host.startsWith('-') || !/^[a-zA-Z0-9_.:-]+$/.test(device ?? ''))
  throw new Error('Set a valid SSH host and connected MOBILE_E2E_DEVICE');
let child;
let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    interrupted = true;
    child?.kill(signal);
  });
async function run(program, args, cwd = frontend) {
  if (interrupted) throw new Error('Interrupted');
  child = spawn(program, args, { cwd, stdio: 'inherit', env: { ...process.env, APPS: '["mobile"]' } });
  const status = await new Promise((done) => {
    child.once('error', () => done(1));
    child.once('exit', (code) => done(code ?? 1));
  });
  child = undefined;
  if (status !== 0) throw new Error(`${program} failed (${status})`);
}
// Detect report prerequisites before spending time building.
await run(process.env.MOBILE_E2E_PYTHON || 'python3', ['-c', 'import defusedxml']);
await run(process.execPath, ['node_modules/wxt/bin/wxt.mjs', 'prepare'], resolve(frontend, 'app/extension'));
for (const gate of ['format', 'quality', 'types', 'unit']) await run(process.execPath, ['tooling/ci/check.mjs', gate]);
await run('mvn', ['-B', '-DskipTests', 'package'], resolve(frontend, '../backend'));
await run(process.execPath, ['tooling/verification/mobile/build-test-apk.mjs']);
const apk = resolve(frontend, 'app/mobile/android/app/build/outputs/apk/release/app-release.apk');
const digest = createHash('sha256').update(readFileSync(apk)).digest('hex');
const remote = `/var/tmp/stayflow-e2e-${digest}.apk`;
if (host === 'local') {
  await run('adb', ['-s', device, 'install', '-r', apk]);
} else {
  await run('scp', [apk, `${host}:${remote}`]);
  // Serial and content-addressed filename are validated; no arbitrary shell input.
  await run('ssh', [
    host,
    `test "$(sha256sum ${remote} | cut -d ' ' -f 1)" = ${digest} && adb -s ${device} install -r ${remote}`,
  ]);
}
mkdirSync(process.env.MOBILE_E2E_REPORTS, { recursive: true, mode: 0o700 });
writeFileSync(
  resolve(process.env.MOBILE_E2E_REPORTS, 'apk.json'),
  JSON.stringify({ sha256: digest, abi: 'x86_64', backend: 'http://127.0.0.1:18781' }) + '\n',
);
await run(process.execPath, ['tooling/verification/mobile/run-matrix.mjs']);
