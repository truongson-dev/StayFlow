import { createServer as createHttpServer } from 'node:http';
import { createServer, type Server, type Socket } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { assertFixtureAlive, runtime } from './live-fixtures';

const servers: { server: Server; sockets: Set<Socket> }[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const { server, sockets } of servers.splice(0)) {
    for (const socket of sockets) socket.destroy();
    await new Promise((done) => server.close(done));
  }
});

async function listen(server: Server) {
  const sockets = new Set<Socket>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  servers.push({ server, sockets });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}
/** Accepts connections and never answers: the stall behind a hung backend, Mailpit or proxy. */
const silent = () => listen(createServer());
const answering = (status: number) =>
  listen(
    createHttpServer((_request, response) => {
      response.statusCode = status;
      response.end();
    }),
  );

it('requests English server copy for the headless fixture English OTP parser', async () => {
  vi.stubEnv('FE_HEADLESS_LIVE_URL', 'http://fixture.invalid');
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetcher);
  const app = runtime();
  try {
    await app.client.request('/probe', z.unknown());
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Accept-Language')).toBe('en');
  } finally {
    await app.dispose();
  }
});

it('fails a stalled backend call in seconds, naming the method and path', async () => {
  vi.stubEnv('FE_HEADLESS_LIVE_URL', await silent());
  const app = runtime('a', 300);
  const began = Date.now();
  try {
    await expect(
      app.client.request('/api/booking/b1/check-in?step=confirm', z.unknown(), { method: 'POST', json: {} }),
    ).rejects.toThrow('fixture POST /api/booking/b1/check-in exceeded 0.3s');
    expect(Date.now() - began).toBeLessThan(3000);
  } finally {
    await app.dispose();
  }
});

it.each([
  ['backend', 'FE_HEADLESS_LIVE_URL', 'FE_HEADLESS_MAIL_URL'],
  ['mailpit', 'FE_HEADLESS_MAIL_URL', 'FE_HEADLESS_LIVE_URL'],
])('liveness gate names the stalled %s', async (component, stalled, healthy) => {
  vi.stubEnv(stalled, await silent());
  // The backend probe accepts 401 (not signed in); Mailpit's info endpoint answers 200.
  vi.stubEnv(healthy, await answering(healthy === 'FE_HEADLESS_LIVE_URL' ? 401 : 200));
  // Not a disposable database name, so the database probe fails without ever calling docker.
  vi.stubEnv('FE_HEADLESS_DB_CONTAINER', 'not-a-fixture');
  const began = Date.now();
  const failure = await assertFixtureAlive(300).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(Error);
  const message = (failure as Error).message;
  expect(message).toContain(`fixture liveness: ${component} exceeded 0.3s`);
  // The other HTTP service answered, so only the stalled one is blamed; the invalid database name is named too.
  expect(message).not.toContain(component === 'backend' ? 'liveness: mailpit' : 'liveness: backend');
  expect(message).toContain('fixture liveness: database');
  expect(Date.now() - began).toBeLessThan(3000);
});
