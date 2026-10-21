import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import { pwaFixtureConfiguration } from './pwa-fixture-origin.mjs';
import { startPwaGateway, pwaGatewayAddress } from './pwa-host';
import { startSocketRelay } from './socket-relay.mjs';

afterEach(() => vi.unstubAllEnvs());

it('lets the public route process import the same gateway without a Vitest runtime', () => {
  const moduleUrl = new URL('./pwa-gateway.mjs', import.meta.url).href;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(moduleUrl)})`], {
    encoding: 'utf8',
    timeout: 10_000,
  });
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
});

it('rejects public PWA verification without its disposable backend before starting a host', () => {
  const environment = { ...process.env };
  delete environment.FE_HEADLESS_LIVE_URL;
  delete environment.FE_HEADLESS_PWA_GATEWAY_PORT;
  const script = fileURLToPath(new URL('../ci/routes.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script, 'pwa'], {
    encoding: 'utf8',
    timeout: 10_000,
    env: environment,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    'Public PWA verification requires its disposable backend and trusted guest gateway port',
  );
});

it('uses the same exact loopback port for the backend cookie origin, guest URL and browser gateway', async () => {
  const backend = createServer((_request, response) => response.end('fixture-api'));
  await new Promise((done) => backend.listen(0, '127.0.0.1', done));
  const backendPort = backend.address().port;
  const relay = await startSocketRelay();
  const port = relay.port;
  const config = pwaFixtureConfiguration(port, '/guest');
  expect(new URL(config.appUrl).origin).toBe(config.origin);
  vi.stubEnv('FE_HEADLESS_PWA_GATEWAY_PORT', config.gatewayPort);
  vi.stubEnv('FE_HEADLESS_PWA_GATEWAY_SOCKET', relay.path);
  const guest = await startPwaGateway(backendPort, `http://127.0.0.1:${backendPort}`);
  const consoleGateway = await startPwaGateway(backendPort, `http://127.0.0.1:${backendPort}`, { guest: false });
  try {
    expect(`http://127.0.0.1:${pwaGatewayAddress(guest).port}`).toBe(config.origin);
    expect(consoleGateway.address().port).not.toBe(port);
    expect(await (await fetch(`${config.origin}/api/probe`)).text()).toBe('fixture-api');
  } finally {
    await relay.close();
    for (const server of [guest, consoleGateway, backend]) {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
});

it.each([0, -1, 1023, 65536, 1.5, NaN])('rejects invalid guest fixture port %s', (port) => {
  expect(() => pwaFixtureConfiguration(port)).toThrow('Invalid PWA fixture port');
});

it('fails clearly when the trusted guest port is occupied instead of switching origin', async () => {
  const occupied = createServer();
  await new Promise((done) => occupied.listen(0, '127.0.0.1', done));
  vi.stubEnv('FE_HEADLESS_PWA_GATEWAY_PORT', String(occupied.address().port));
  try {
    await expect(startPwaGateway(18766, 'http://127.0.0.1:18781')).rejects.toMatchObject({ code: 'EADDRINUSE' });
  } finally {
    await new Promise((done) => occupied.close(done));
  }
});
