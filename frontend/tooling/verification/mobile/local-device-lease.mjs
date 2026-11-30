import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { registerDevFixture } from '../dev-instance.mjs';

// The host start/stop helper shares this lock. Acquire before APK installation,
// not just before fixtures: another worktree must never replace a running test APK.
export async function acquireLocalDeviceLease(lock = '/run/lock/stayflow-waydroid-device.lock') {
  if (process.env.MOBILE_E2E_HOST !== 'local' || process.env.STAYFLOW_LOCAL_DEVICE_LEASE === 'held') return;
  try {
    accessSync(lock, constants.R_OK | constants.W_OK);
  } catch {
    throw new Error(
      'Start the local device with sudo bash infrastructure/ci/waydroid/local-device.sh start before running Android tests.',
    );
  }
  const fixture = registerDevFixture();
  const child = spawn(
    'flock',
    [
      '--nonblock',
      ...(process.platform === 'linux' ? ['--no-fork'] : []),
      '--conflict-exit-code',
      '75',
      lock,
      process.execPath,
      ...process.argv.slice(1),
    ],
    {
      stdio: 'inherit',
      detached: true,
      env: { ...process.env, STAYFLOW_LOCAL_DEVICE_LEASE: 'held' },
    },
  );
  try {
    fixture.child(child);
  } catch (error) {
    child.kill('SIGTERM');
    fixture.close();
    throw error;
  }
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        // The lease holder has already exited.
      }
    });
  const code = await new Promise((done) => {
    child.once('error', () => done(1));
    child.once('exit', (status) => done(status ?? 130));
  });
  fixture.close();
  if (code === 75) console.error('Local Android device is busy; another test owns it. Retry after it finishes.');
  process.exit(code);
}
