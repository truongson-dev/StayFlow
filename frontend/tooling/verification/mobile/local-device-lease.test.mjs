import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('rejects another local device owner and releases the lease on cancellation', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'stayflow-device-lease-'));
  const script = join(directory, 'runner.mjs');
  const lock = join(directory, 'device.lock');
  const ready = join(directory, 'ready');
  writeFileSync(lock, '');
  writeFileSync(
    script,
    `
    import { acquireLocalDeviceLease } from ${JSON.stringify(new URL('./local-device-lease.mjs', import.meta.url).href)};
    import { writeFileSync } from 'node:fs';
    await acquireLocalDeviceLease(${JSON.stringify(lock)});
    writeFileSync(${JSON.stringify(ready)}, 'ready');
    if (!process.argv.includes('--once')) setInterval(() => {}, 1000);
  `,
  );
  const children = [];
  function start(once = false) {
    const child = spawn(process.execPath, [script, ...(once ? ['--once'] : [])], {
      env: { ...process.env, CI: 'true', MOBILE_E2E_HOST: 'local', STAYFLOW_LOCAL_DEVICE_LEASE: '' },
      stdio: 'ignore',
    });
    children.push(child);
    return { child, result: new Promise((done) => child.once('exit', (code) => done(code))) };
  }
  try {
    const first = start();
    await expect.poll(() => existsSync(ready), { timeout: 5000 }).toBe(true);
    expect(await start(true).result).toBe(75);
    first.child.kill('SIGTERM');
    expect(await first.result).toBe(130);
    expect(await start(true).result).toBe(0);
  } finally {
    for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
    rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
