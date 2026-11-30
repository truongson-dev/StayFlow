// Lease the host device after APK/backend preparation; browser fixtures run independently.
// The root-owned controller expires on EOF/heartbeat loss, including runner SIGKILL.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setInterval, clearInterval } from 'node:timers';
import { createInterface } from 'node:readline';

const reports = resolve('test-results/ci/waydroid');
mkdirSync(reports, { recursive: true, mode: 0o700 });
const temporary = mkdtempSync(resolve(tmpdir(), 'stayflow-waydroid-'));
const config = resolve(temporary, 'config');
const address = process.env.WAYDROID_HOST;
const key = process.env.WAYDROID_SSH_KEY;
const knownHosts = process.env.WAYDROID_KNOWN_HOSTS;
if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]+$/.test(address ?? '') || !key || !knownHosts)
  throw new Error('Waydroid host, pinned host key and dedicated SSH credential are required');
writeFileSync(resolve(temporary, 'key'), key + '\n', { mode: 0o600 });
writeFileSync(resolve(temporary, 'known_hosts'), knownHosts + '\n', { mode: 0o600 });
writeFileSync(
  config,
  `Host waydroid-ci
  HostName ${address}
  User stayflow-waydroid
  IdentityFile ${temporary}/key
  IdentitiesOnly yes
  UserKnownHostsFile ${temporary}/known_hosts
  StrictHostKeyChecking yes
  BatchMode yes
  ConnectTimeout 10
  ServerAliveInterval 10
  ServerAliveCountMax 3
`,
  { mode: 0o600 },
);
// Do not pass SSH secrets to fixture/backend children.
delete process.env.WAYDROID_SSH_KEY;
delete process.env.WAYDROID_KNOWN_HOSTS;
const lease = spawn('ssh', ['-F', config, 'waydroid-ci', 'sudo -n /usr/local/libexec/stayflow-waydroid-lease'], {
  stdio: ['pipe', 'pipe', 'inherit'],
});
let child;
let interrupted = false;
let leased = false;
let closing = false;
let code = 1;
let leaseExit;
let leaseId;
let animationDevice;
const originalAnimationScales = new Map();
function animationSetting(action, name, value = '') {
  const result = spawnSync(
    'ssh',
    ['-F', config, 'waydroid-ci', `adb -s ${animationDevice} shell settings ${action} global ${name} ${value}`],
    { encoding: 'utf8', timeout: 10000 },
  );
  if (result.status !== 0) throw new Error('Android animation configuration failed');
  return result.stdout.trim();
}
const closed = new Promise((done) =>
  lease.once('exit', (status) => {
    leaseExit = status;
    if (!closing) {
      interrupted = true;
      child?.kill('SIGTERM');
    }
    done();
  }),
);
lease.stdin.on('error', () => {});
const heartbeat = setInterval(() => lease.stdin.write('.'), 10000);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    interrupted = true;
    child?.kill('SIGTERM');
    // Root controller owns final cleanup even when the runner kills this process.
    lease.stdin.end();
  });
function command(program, args) {
  const result = spawnSync(program, args, { stdio: 'inherit', timeout: 120000 });
  if (result.status !== 0) throw new Error(`${program} failed (${result.status})`);
}
try {
  console.info('Waiting for exclusive Waydroid lease (up to 30 minutes)');
  const metadata = await new Promise((done, reject) => {
    const timer = setTimeout(() => reject(new Error('Waydroid lease timed out')), 2100000);
    const lines = createInterface({ input: lease.stdout });
    lines.on('line', (line) => {
      try {
        const value = JSON.parse(line);
        if (!/^[a-f0-9]{32}$/.test(value.lease) || !/^192\.168\.240\.\d+:5555$/.test(value.device))
          throw new Error('Invalid device');
        clearTimeout(timer);
        done(value);
      } catch {
        clearTimeout(timer);
        reject(new Error('Invalid Waydroid readiness response'));
      }
    });
    lease.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    lease.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Waydroid lease ended before readiness'));
    });
  });
  leased = true;
  leaseId = metadata.lease;
  if (interrupted) throw new Error('Interrupted');
  const controllerSha256 = createHash('sha256')
    .update(readFileSync('../infrastructure/ci/waydroid/lease.py'))
    .digest('hex');
  if (metadata.controllerSha256 !== controllerSha256)
    throw new Error('Installed Waydroid controller differs from reviewed source; host provisioning review required');
  animationDevice = metadata.device;
  metadata.animationScales = {};
  for (const name of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
    const previous = animationSetting('get', name);
    if (previous !== 'null' && !/^\d+(\.\d+)?$/.test(previous)) throw new Error('Invalid animation scale');
    originalAnimationScales.set(name, previous);
    animationSetting('put', name, '0');
    const current = animationSetting('get', name);
    if (current === '' || Number(current) !== 0) throw new Error('Android animations remain enabled');
    metadata.animationScales[name] = Number(current);
  }
  writeFileSync(resolve(reports, 'runtime.json'), JSON.stringify(metadata, null, 2) + '\n');
  console.info(`Waydroid ready: ${metadata.device}; ${metadata.renderer}`);
  const apk = resolve('app/mobile/android/app/build/outputs/apk/release/app-release.apk');
  const sha256 = createHash('sha256').update(readFileSync(apk)).digest('hex');
  const remote = `/home/stayflow-waydroid/test-${sha256}.apk`;
  command('scp', ['-F', config, apk, `waydroid-ci:${remote}`]);
  command('ssh', [
    '-F',
    config,
    'waydroid-ci',
    `test "$(sha256sum ${remote} | cut -d ' ' -f 1)" = ${sha256} && { adb -s ${metadata.device} uninstall com.diid.stayflow >/dev/null 2>&1 || true; } && adb -s ${metadata.device} install ${remote}; status=$?; rm -f ${remote}; exit $status`,
  ]);
  writeFileSync(
    resolve(reports, 'apk.json'),
    JSON.stringify({ sha256, source: process.env.SOURCE_SHA, abi: 'x86_64', backend: 'http://127.0.0.1:18781' }) + '\n',
  );
  child = spawn(process.execPath, ['tooling/verification/mobile/run-matrix.mjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      MOBILE_E2E_HOST: 'waydroid-ci',
      MOBILE_E2E_SSH_CONFIG: config,
      MOBILE_E2E_DEVICE: metadata.device,
      MOBILE_E2E_REPORTS: reports,
      MOBILE_E2E_MANAGED: '1',
      MOBILE_E2E_MAESTRO: '/opt/stayflow-waydroid/maestro/bin/maestro',
      MOBILE_E2E_JAVA_HOME: '/opt/stayflow-waydroid/java',
    },
  });
  code = await new Promise((done) => {
    child.once('error', () => done(1));
    child.once('exit', (status) => done(status ?? 1));
  });
  const matrix = JSON.parse(readFileSync(resolve(reports, 'matrix.json'), 'utf8'));
  if (
    matrix.passed !== true ||
    matrix.interrupted !== false ||
    matrix.results.length !== 1 ||
    matrix.results[0].locale !== 'vi' ||
    matrix.results[0].status !== 0
  )
    code = 1;
} finally {
  for (const [name, previous] of originalAnimationScales) {
    try {
      animationSetting(previous === 'null' ? 'delete' : 'put', name, previous === 'null' ? '' : previous);
      if (animationSetting('get', name) !== previous) {
        code = 1;
        console.error('Android animation setting restoration did not match');
      }
    } catch {
      code = 1;
      console.error('Android animation setting restoration failed');
    }
  }
  closing = true;
  clearInterval(heartbeat);
  lease.stdin.end();
  let shutdownTimer;
  await Promise.race([
    closed,
    new Promise((done) => {
      shutdownTimer = setTimeout(done, 60000);
    }),
  ]);
  clearTimeout(shutdownTimer);
  if (lease.exitCode === null && lease.signalCode === null) {
    lease.kill('SIGTERM');
    code = 1;
  }
  if (leased) {
    let confirmed = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      const result = spawnSync(
        'ssh',
        ['-F', config, 'waydroid-ci', `cat /run/stayflow-waydroid-cleanup/${leaseId}.json`],
        { encoding: 'utf8', timeout: 15000 },
      );
      try {
        const cleanup = JSON.parse(result.stdout);
        if (result.status === 0 && cleanup.lease === leaseId && cleanup.inactive) {
          writeFileSync(resolve(reports, 'cleanup.json'), JSON.stringify(cleanup) + '\n');
          confirmed = true;
          break;
        }
        await new Promise((done) => setTimeout(done, 500));
      } catch {
        await new Promise((done) => setTimeout(done, 500));
      }
    }
    if (!confirmed) {
      code = 1;
      console.error('Waydroid cleanup was not confirmed');
    }
  }
  writeFileSync(resolve(reports, 'lease.json'), JSON.stringify({ leased, interrupted, leaseExit, code }) + '\n');
  rmSync(temporary, { recursive: true, force: true });
}
process.exitCode = interrupted ? 1 : code;
