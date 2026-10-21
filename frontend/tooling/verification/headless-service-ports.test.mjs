import { createServer } from 'node:net';
import { createSocket } from 'node:dgram';
import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { namespaceServiceArguments, claimHeadlessServicePorts } from './headless-service-ports.mjs';

async function bind(port, udp = false) {
  const socket = udp ? createSocket('udp4') : createServer();
  return new Promise((resolve, reject) => {
    socket.once('error', (error) => {
      if (udp) socket.close();
      reject(error);
    });
    const ready = () => resolve(() => new Promise((done) => socket.close(done)));
    if (udp) socket.bind(port, '127.0.0.1', ready);
    else socket.listen(port, '127.0.0.1', ready);
  });
}

it('assigns distinct TCP and UDP service ports without pre-binding any listener', async () => {
  const [first, second] = await Promise.all([claimHeadlessServicePorts(), claimHeadlessServicePorts()]);
  try {
    const tcp = (lease) =>
      Object.entries(lease.ports)
        .filter(([name]) => name !== 'livekitUdp')
        .map(([, port]) => port);
    expect(new Set([...tcp(first), ...tcp(second)]).size).toBe(10);
    expect(first.ports.livekitUdp).not.toBe(second.ports.livekitUdp);
    const release = await bind(first.ports.postgres);
    await release();
    const releaseUdp = await bind(first.ports.livekitUdp, true);
    await releaseUdp();
    const releaseSecond = await bind(second.ports.postgres);
    await releaseSecond();
  } finally {
    await first.close();
    await second.close();
  }
  for (const lease of [first, second]) {
    for (const [name, port] of Object.entries(lease.ports)) {
      const release = await bind(port, name === 'livekitUdp');
      await release();
    }
  }
});

it('cleans every assignment when fixture startup fails', async () => {
  const lease = await claimHeadlessServicePorts();
  try {
    throw new Error('simulated Docker startup failure');
  } catch (error) {
    expect(error.message).toBe('simulated Docker startup failure');
  } finally {
    await lease.close();
  }
  await lease.close(); // Cleanup may follow both signal and finally.
  for (const [name, port] of Object.entries(lease.ports)) {
    const release = await bind(port, name === 'livekitUdp');
    await release();
  }
});

it('configures all namespace listeners explicitly without external discovery or fixed RTC ports', () => {
  const ports = {
    postgres: 31001,
    smtp: 31002,
    mailHttp: 31003,
    livekitHttp: 31004,
    livekitTcp: 31005,
    livekitUdp: 31006,
  };
  const args = namespaceServiceArguments(ports);
  expect(args.postgres).toContain('listen_addresses=127.0.0.1');
  expect(args.postgres.slice(0, 3)).toEqual(['postgres', '-p', '31001']);
  expect(args.mail).toContain('127.0.0.1:31002');
  expect(args.mail).toContain('127.0.0.1:31003');
  expect(JSON.parse(args.voice[1])).toEqual({
    port: 31004,
    rtc: { tcp_port: 31005, udp_port: 31006, use_external_ip: false, node_ip: '127.0.0.1' },
  });
});

it('keeps a cross-process claim while the service directly binds and releases it only after cleanup', async () => {
  const first = await claimHeadlessServicePorts({ names: ['backend'] });
  const port = first.ports.backend;
  try {
    const moduleUrl = new URL('./headless-service-ports.mjs', import.meta.url).href;
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      import { claimHeadlessServicePorts } from ${JSON.stringify(moduleUrl)};
      try {
        const lease = await claimHeadlessServicePorts({ names: ['backend'], minimumPort: ${port}, maximumPort: ${port} });
        await lease.close();
        process.exitCode = 1;
      } catch (error) {
        if (error.message !== 'No unclaimed non-ephemeral fixture port available') throw error;
      }
    `,
      ],
      { encoding: 'utf8', timeout: 5000 },
    );
    expect(result.status, result.stderr).toBe(0);
    // The service itself can bind while competing fixture allocators cannot claim it.
    const stop = await bind(port);
    await stop();
  } finally {
    await first.close();
  }
  const next = await claimHeadlessServicePorts({ names: ['backend'], minimumPort: port, maximumPort: port });
  expect(next.ports.backend).toBe(port);
  await next.close();
});

it('does not probe sockets even when an assigned service port is occupied', async () => {
  const first = await claimHeadlessServicePorts({ names: ['service'] });
  const port = first.ports.service;
  const stop = await bind(port);
  await first.close();
  let next;
  try {
    // Assignment is coordination, never a reserve-close promise about kernel availability.
    next = await claimHeadlessServicePorts({ names: ['service'], minimumPort: port, maximumPort: port });
    expect(next.ports.service).toBe(port);
    await expect(bind(port)).rejects.toMatchObject({ code: 'EADDRINUSE' });
  } finally {
    await stop();
    await next?.close();
  }
});
