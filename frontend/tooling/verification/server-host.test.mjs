import { expect, it } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { spawnHost, startServerHost } from './server-host.mjs';

const server = `
  const http = require('node:http');
  const server = http.createServer((req, res) => res.end(String(process.pid)));
  server.listen(0, '127.0.0.1', () => {
    process.stdout.write('Local: http://127.0.0.1:');
    setTimeout(() => console.log(server.address().port), 10);
  });
`;

it('starts concurrent hosts with distinct kernel-owned ports and serves both simultaneously', async () => {
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, () => startServerHost(process.execPath, ['-e', server])),
  );
  const hosts = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  try {
    expect(hosts).toHaveLength(8);
    expect(new Set(hosts.map((host) => host.port)).size).toBe(8);
    for (const host of hosts) expect(await (await fetch(host.origin)).text()).toBe(String(host.child.pid));
  } finally {
    await Promise.all(hosts.map((host) => host.stop()));
  }
});

it('retains the bound URL when later output exceeds the diagnostic tail', async () => {
  const host = await startServerHost(process.execPath, [
    '-e',
    server.replace(
      'console.log(server.address().port)',
      "{ console.log(server.address().port); process.stdout.write('x'.repeat(128 * 1024)); }",
    ),
  ]);
  try {
    expect((await fetch(host.origin)).status).toBe(200);
  } finally {
    await host.stop();
  }
});

it('drains both pipes and includes final stderr and exit status on early exit', async () => {
  await expect(
    startServerHost(process.execPath, [
      '-e',
      `
    process.stdout.write('x'.repeat(256 * 1024));
    process.stderr.write('y'.repeat(256 * 1024));
    process.stderr.write('EADDRINUSE: fixture bind failed\\n', () => process.exit(23));
  `,
    ]),
  ).rejects.toThrow(/exit code=23, signal=null[\s\S]*EADDRINUSE: fixture bind failed/);
});

it('keeps the final stderr line when verbose stdout arrives after it', async () => {
  await expect(
    startServerHost(process.execPath, [
      '-e',
      `
    process.stderr.write('EADDRINUSE: fixture bind failed\\n', () =>
      process.stdout.write('x'.repeat(256 * 1024), () => process.exit(23)),
    );
  `,
    ]),
  ).rejects.toThrow(/exit code=23[\s\S]*EADDRINUSE: fixture bind failed/);
});

it('reports signal termination rather than waiting for startup timeout', async () => {
  await expect(
    startServerHost(process.execPath, [
      '-e',
      "process.stderr.write('terminated\\n', () => process.kill(process.pid, 'SIGTERM'))",
    ]),
  ).rejects.toThrow(/signal=SIGTERM[\s\S]*terminated/);
});

it('reports a spawn failure without an unhandled error', async () => {
  await expect(startServerHost('/nonexistent/stayflow-test-host', [])).rejects.toThrow(/ENOENT/);
});

it('bounds startup without an advertised URL and keeps its diagnostics', async () => {
  await expect(
    startServerHost(process.execPath, ['-e', "console.error('startup stalled'); setInterval(() => {}, 1000)"], {
      timeoutMs: 300,
    }),
  ).rejects.toThrow(/within 300ms[\s\S]*startup stalled/);
});

it('waits for shutdown and lets repeated cleanup share the same completion', async () => {
  const host = await startServerHost(process.execPath, ['-e', server]);
  const first = host.stop();
  expect(host.stop()).toBe(first);
  await first;
  expect(host.stopped).toBe(true);
  await expect(fetch(host.origin)).rejects.toThrow();
});

it('bounds a host which binds but never answers a readiness request', async () => {
  const started = Date.now();
  await expect(
    startServerHost(
      process.execPath,
      [
        '-e',
        `
    const server = require('node:http').createServer(() => {});
    server.listen(0, '127.0.0.1', () => console.log('Local: http://127.0.0.1:' + server.address().port));
  `,
      ],
      { timeoutMs: 300 },
    ),
  ).rejects.toThrow('within 300ms');
  expect(Date.now() - started).toBeLessThan(3000);
});

function killGroup(pid) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

async function processRunning(pid) {
  try {
    const status = await readFile(`/proc/${pid}/stat`, 'utf8');
    return !status.slice(status.lastIndexOf(')') + 2).startsWith('Z');
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

it.each(['SIGTERM', 'SIGINT', 'exit', 'CI stopAll'])(
  'kills the detached host and descendants when its owner receives %s',
  async (event) => {
    const moduleUrl = new URL('./server-host.mjs', import.meta.url).href;
    const descendant = `process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)`;
    const childCode = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', ${JSON.stringify(descendant)}], { stdio: 'ignore' });
    process.on('SIGTERM', () => {});
    console.log('DESCENDANT', child.pid);
    setInterval(() => {}, 1000);
  `;
    const ownerSource = `
    import { spawnHost } from ${JSON.stringify(moduleUrl)};
    const host = spawnHost(process.execPath, ['-e', ${JSON.stringify(childCode)}], {
      onOutput: (text) => {
        if (text.includes('DESCENDANT')) {
          console.log('OWNED', host.child.pid, text.trim());
          ${event === 'exit' ? 'process.exit(0);' : ''}
        }
      },
    });
  `;
    const runnerUrl = new URL('../ci/processes.mjs', import.meta.url).href;
    const source =
      event === 'CI stopAll'
        ? `
      import { run, handleSignals } from ${JSON.stringify(runnerUrl)};
      handleSignals();
      await run(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(ownerSource)}]);
    `
        : ownerSource;
    const owner = spawnHost(process.execPath, ['--input-type=module', '-e', source]);
    let pids = [];
    try {
      await expect.poll(() => owner.output, { timeout: 3000 }).toMatch(/OWNED (\d+) DESCENDANT (\d+)/);
      pids = owner.output
        .match(/OWNED (\d+) DESCENDANT (\d+)/)
        .slice(1)
        .map(Number);
      if (event !== 'exit') owner.child.kill(event === 'CI stopAll' ? 'SIGTERM' : event);
      await expect.poll(async () => Promise.all(pids.map(processRunning)), { timeout: 3000 }).toEqual([false, false]);
    } finally {
      // Failed assertions must not leak the very group this regression exercises.
      if (pids[0]) killGroup(pids[0]);
      await owner.stop();
    }
  },
);

it('waits for a slow graceful host shutdown before resolving cleanup', async () => {
  const host = await startServerHost(process.execPath, [
    '-e',
    server +
      `
    process.on('SIGTERM', () => setTimeout(() => process.exit(0), 250));
  `,
  ]);
  const started = Date.now();
  try {
    await host.stop();
    expect(Date.now() - started).toBeGreaterThanOrEqual(200);
    expect(host.child.exitCode).toBe(0);
  } finally {
    await host.stop();
  }
});

it('awaits every destructured Console host cleanup caller', async () => {
  const directory = new URL('.', import.meta.url);
  let callers = 0;
  for (const file of await readdir(directory)) {
    if (!/\.(mjs|ts)$/.test(file) || file === 'server-host.test.mjs') continue;
    const source = await readFile(new URL(file, directory), 'utf8');
    if (!source.includes('await startConsoleHost(')) continue;
    callers++;
    expect(source, file).not.toMatch(/(?<!await )\bstop\(\);/);
    expect(source, file).toMatch(/await (?:stop\(\)|cleanupAll\([\s\S]*?\bstop\b)/);
  }
  expect(callers).toBeGreaterThan(20);
});

it('force-kills an uncooperative host within the shutdown bound', async () => {
  const host = await startServerHost(process.execPath, [
    '-e',
    server +
      `
    process.on('SIGTERM', () => {});
  `,
  ]);
  const started = Date.now();
  try {
    await host.stop();
    expect(host.child.signalCode).toBe('SIGKILL');
    expect(Date.now() - started).toBeLessThan(6500);
  } finally {
    await host.stop();
  }
}, 10_000);

it('removes owner lifecycle hooks after every host is cleaned up', async () => {
  const events = ['exit', 'SIGTERM', 'SIGINT'];
  const before = events.map((event) => process.listenerCount(event));
  const host = await startServerHost(process.execPath, ['-e', server]);
  await host.stop();
  expect(events.map((event) => process.listenerCount(event))).toEqual(before);
});
