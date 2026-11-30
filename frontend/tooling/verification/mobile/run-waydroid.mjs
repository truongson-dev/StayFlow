// Invoked only by run-headless-live.mjs --mobile: fresh seed per language, API-arranged guest request, real UI mutations.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { arrangeBareGuestTask, arrangeGuestTask, sendFixtureReply } from './prepare-notification.mjs';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { acquireLocalDeviceLease } from './local-device-lease.mjs';
import { ownedFixturePhotos } from './fixture-media.mjs';
await acquireLocalDeviceLease();
const frontend = fileURLToPath(new URL('../../..', import.meta.url));
const locale = process.env.MOBILE_E2E_LOCALE;
const database = process.env.FE_HEADLESS_DB_CONTAINER;
if (locale !== 'vi') throw new Error('Set MOBILE_E2E_LOCALE=vi');
if (!/^stayflow-fe-db-[a-f0-9]{12}$/.test(database ?? '')) throw new Error('Fresh disposable DB required');
const host = process.env.MOBILE_E2E_HOST || 'srv-diid';
const localDevice = host === 'local';
if (!/^[a-zA-Z0-9_.-]+$/.test(host) || host.startsWith('-')) throw new Error('Invalid SSH host alias');
const device = process.env.MOBILE_E2E_DEVICE;
if (!/^[a-zA-Z0-9_.:-]+$/.test(device ?? '')) throw new Error('Set MOBILE_E2E_DEVICE to connected ADB serial');
const maestro = process.env.MOBILE_E2E_MAESTRO || '/var/tmp/waydroid-e2e-trial/maestro-check/maestro/bin/maestro';
const managed = process.env.MOBILE_E2E_MANAGED === '1';
const sshOptions = process.env.MOBILE_E2E_SSH_CONFIG ? ['-F', process.env.MOBILE_E2E_SSH_CONFIG] : [];
const javaHome =
  process.env.MOBILE_E2E_JAVA_HOME || '/var/tmp/waydroid-e2e-trial/maestro-check/java/jdk-21.0.12.1+1-jre';
const local = resolve(process.env.MOBILE_E2E_REPORTS || 'test-results/mobile-waydroid', locale);
if (existsSync(local)) throw new Error('Use a fresh MOBILE_E2E_REPORTS directory for this run');
mkdirSync(local, { recursive: true, mode: 0o700 });
chmodSync(local, 0o700);
const q = (value) => "'" + String(value).replaceAll("'", "'\"'\"'") + "'";
function run(program, args, options = {}) {
  if (['ssh', 'scp'].includes(program)) args = [...sshOptions, ...args];
  const result = spawnSync(program, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    if (program === 'ssh' && result.stderr?.includes('remote port forwarding failed'))
      throw new Error('Remote fixture ports are busy; close the previous trial tunnel before retrying');
    throw new Error(`${program} failed (${result.status})`);
  }
  return result.stdout?.trim();
}
function ssh(command) {
  return localDevice ? run('bash', ['-c', command]) : run('ssh', [host, command]);
}
function db(sql) {
  return JSON.parse(
    run(
      'docker',
      ['exec', '-i', database, 'psql', '-U', 'headless', '-d', 'headless', '-At', '-v', 'ON_ERROR_STOP=1'],
      { input: sql },
    ),
  );
}
const remote = ssh('mktemp -d /var/tmp/stayflow-maestro-XXXXXXXX');
if (!/^\/var\/tmp\/stayflow-maestro-[a-zA-Z0-9]+$/.test(remote)) throw new Error('Unexpected artifact path');
// UNIX control sockets have a short path limit; worktree/report paths may be much longer.
const controlDirectory = mkdtempSync(resolve(tmpdir(), 'stayflow-mobile-ssh-'));
const socket = resolve(controlDirectory, 'control');
const flows = [
  '01-session',
  '02-task',
  '05-notifications',
  '06-complete-task',
  '07-complete-task-without-evidence',
  '04-settings',
];
const results = [];
let tunnel = false;
let reverse = false;
let bareTaskId;
let child;
let remoteUnit;
let interrupted = false;
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    interrupted = true;
    if (child) {
      if (localDevice) {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          /* Process group already exited. */
        }
      } else child.kill('SIGTERM');
    }
  });
try {
  if (process.env.FE_HEADLESS_LIVE_URL !== 'http://127.0.0.1:18781') throw new Error('Fixture must use APK port 18781');
  const mail = new URL(process.env.FE_HEADLESS_MAIL_URL);
  if (mail.hostname !== '127.0.0.1' || mail.protocol !== 'http:') throw new Error('Mail sink must be local');
  ssh(
    `mkdir -p ${q(remote + '/frontend/tooling/verification')} ${q(remote + '/frontend/app/mobile/assets')} ${q(remote + '/reports')}`,
  );
  if (localDevice) {
    cpSync(resolve(frontend, 'tooling/verification/mobile'), remote + '/frontend/tooling/verification/mobile', {
      recursive: true,
    });
    cpSync(resolve(frontend, 'app/mobile/assets/icon.png'), remote + '/frontend/app/mobile/assets/icon.png');
  } else {
    run('scp', [
      '-r',
      resolve(frontend, 'tooling/verification/mobile'),
      `${host}:${remote}/frontend/tooling/verification/`,
    ]);
    run('scp', [resolve(frontend, 'app/mobile/assets/icon.png'), `${host}:${remote}/frontend/app/mobile/assets/`]);
    run('ssh', [
      '-M',
      '-S',
      socket,
      '-fNT',
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ServerAliveInterval=30',
      '-R',
      '127.0.0.1:18781:127.0.0.1:18781',
      '-R',
      `127.0.0.1:18782:127.0.0.1:${mail.port}`,
      host,
    ]);
    tunnel = true;
  }
  ssh(`adb -s ${q(device)} reverse tcp:18781 tcp:18781`);
  reverse = true;
  // addMedia stops after Android runs out of unique "icon (N).png" names on a long-lived device.
  const fixtureHash = createHash('sha256')
    .update(readFileSync(resolve(frontend, 'app/mobile/assets/icon.png')))
    .digest('hex');
  const checksums = ssh(
    `adb -s ${q(device)} shell ${q("if [ -d /sdcard/Pictures ]; then find /sdcard/Pictures -maxdepth 1 -type f -name 'icon*.png' -exec sha256sum {} +; fi")}`,
  );
  const ownedPhotos = ownedFixturePhotos(checksums, fixtureHash);
  if (ownedPhotos.length) ssh(`adb -s ${q(device)} shell ${q('rm -f -- ' + ownedPhotos.map(q).join(' '))}`);
  const arranged = await arrangeGuestTask(process.env.FE_HEADLESS_LIVE_URL, locale, mail.origin);
  // Backend-issued UUIDs only; they are interpolated into the read-only effects query below.
  if (![arranged.taskId, arranged.channelId].every((id) => /^[0-9a-f-]{36}$/.test(id)))
    throw new Error('Unexpected arranged identifiers');
  const before = db(`SELECT json_build_object('status',status) FROM requests WHERE id='${arranged.taskId}';`);
  if (before.status !== 'broadcasted') throw new Error('Task fixture is not pristine');
  for (const flow of flows) {
    if (interrupted) throw new Error('Interrupted');
    remoteUnit = remote.split('/').at(-1) + '-' + flow;
    const prefix =
      managed || localDevice
        ? ''
        : `systemd-run --quiet --unit=${q(remoteUnit)} --collect --wait --pipe --property=TimeoutStopSec=3s `;
    const command = `${prefix}timeout --signal=TERM --kill-after=10s 240s env JAVA_HOME=${q(javaHome)} MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true ${q(maestro)} --device ${q(device)} test -e LOCALE=${q(locale)} -e MAIL_URL=${q(localDevice ? mail.origin : 'http://127.0.0.1:18782')} --test-output-dir ${q(remote + '/reports/artifacts-' + flow)} --format junit --output ${q(remote + '/reports/' + flow + '.xml')} --debug-output ${q(remote + '/reports/debug-' + flow)} ${q(remote + '/frontend/tooling/verification/mobile/' + flow + '.yaml')} >${q(remote + '/reports/' + flow + '.log')} 2>&1`;
    if (flow === '05-notifications')
      await sendFixtureReply(process.env.FE_HEADLESS_LIVE_URL, locale, mail.origin, arranged);
    if (flow === '07-complete-task-without-evidence') {
      bareTaskId = await arrangeBareGuestTask(process.env.FE_HEADLESS_LIVE_URL, locale, mail.origin, arranged);
      if (!/^[0-9a-f-]{36}$/.test(bareTaskId)) throw new Error('Unexpected arranged identifiers');
    }
    const start = Date.now();
    child = localDevice
      ? spawn('bash', ['-c', command], { stdio: 'ignore', detached: true })
      : spawn('ssh', [...sshOptions, host, command], { stdio: 'ignore' });
    const timeout = setTimeout(() => {
      if (localDevice) {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          /* Process group already exited. */
        }
      } else child.kill('SIGTERM');
    }, 300000);
    const status = await new Promise((done) => {
      child.once('error', () => done(1));
      child.once('exit', (code) => done(code ?? 1));
    });
    clearTimeout(timeout);
    child = undefined;
    results.push({ flow, status, seconds: (Date.now() - start) / 1000 });
    console.info(`${locale} ${flow}: ${status === 0 ? 'PASS' : 'FAIL'}`);
    if (status !== 0) throw new Error(`${locale}/${flow} failed; inspect restricted artifacts`);
  }
  const effects = db(`SELECT json_build_object(
    'task', (SELECT status FROM requests WHERE id='${arranged.taskId}'),
    'evidence', (SELECT count(*) FROM request_attachments WHERE request_id='${arranged.taskId}' AND purpose='evidence' AND size_bytes>0 AND uploaded_by_staff_id='dev-housekeeper-b'),
    'bareTask', (SELECT status FROM requests WHERE id='${bareTaskId}'),
    'bareAttachments', (SELECT count(*) FROM request_attachments WHERE request_id='${bareTaskId}'),
    'messages', (SELECT count(*) FROM communication_messages WHERE channel_id='${arranged.channelId}' AND sender_staff_id='dev-housekeeper-b' AND body='Maestro E2E ${locale}'),
    'readNotifications', (SELECT count(*) FROM notifications n JOIN communication_messages m ON m.id=n.message_id WHERE n.staff_id='dev-housekeeper-b' AND m.body='Guest reply ${locale}' AND n.read_at IS NOT NULL),
    'activeShifts', (SELECT count(*) FROM staff_work_shifts WHERE staff_id='dev-housekeeper-b' AND ended_at IS NULL),
    'activeSessions', (SELECT count(*) FROM auth_refresh_sessions WHERE subject_id='dev-housekeeper-b' AND revoked_at IS NULL AND replaced_by_jti IS NULL)
  );`);
  writeFileSync(resolve(local, 'effects.json'), JSON.stringify(effects, null, 2) + '\n', { mode: 0o600 });
  if (
    effects.task !== 'completed' ||
    effects.evidence !== 1 ||
    // Completing needs neither a photo nor a note: the second request ends completed with nothing attached.
    effects.bareTask !== 'completed' ||
    effects.bareAttachments !== 0 ||
    effects.messages !== 1 ||
    effects.readNotifications !== 1 ||
    // Settings explicitly ends duty before signing out.
    effects.activeShifts !== 0 ||
    effects.activeSessions !== 0
  )
    throw new Error('Backend effects do not match completed UI workflows');
} finally {
  // Release the detached SSH master before any remote cleanup can block or be interrupted.
  if (tunnel) spawnSync('ssh', [...sshOptions, '-S', socket, '-O', 'exit', host], { stdio: 'ignore', timeout: 2000 });
  if (remoteUnit && !managed && !localDevice) {
    try {
      ssh(`systemctl stop --no-block ${q(remoteUnit + '.service')}`);
    } catch {
      /* completed units are collected */
    }
  }
  if (reverse) {
    try {
      ssh(`adb -s ${q(device)} reverse --remove tcp:18781`);
    } catch {
      /* tunnel cleanup continues */
    }
  }
  rmSync(controlDirectory, { recursive: true, force: true });
  writeFileSync(
    resolve(local, 'summary.json'),
    JSON.stringify({ locale, remote, results, interrupted }, null, 2) + '\n',
    { mode: 0o600 },
  );
  if (localDevice) cpSync(remote + '/reports', resolve(local, 'reports'), { recursive: true });
  else run('scp', ['-r', `${host}:${remote}/reports`, local]);
  if (managed || localDevice) ssh(`rm -rf -- ${q(remote)}`);
}

run(
  process.env.MOBILE_E2E_PYTHON || 'python3',
  [resolve(frontend, 'tooling/verification/mobile/verify-reports.py'), resolve(local, 'reports')],
  { stdio: 'inherit' },
);
