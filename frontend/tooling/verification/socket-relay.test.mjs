import { createServer } from 'node:http';
import { createServer as createSocketServer } from 'node:net';
import { expect, it } from 'vitest';
import { startSocketRelay } from './socket-relay.mjs';

it('keeps its public port bound across child listener startup and replacement', async () => {
  const relay = await startSocketRelay();
  try {
    for (const body of ['first child', 'next child']) {
      const contender = createSocketServer();
      await expect(
        new Promise((done, reject) => {
          contender.once('error', reject);
          contender.listen(relay.port, '127.0.0.1', done);
        }),
      ).rejects.toMatchObject({ code: 'EADDRINUSE' });
      const server = createServer((_request, response) => response.end(body));
      await new Promise((done) => server.listen(relay.path, done));
      try {
        expect(await (await fetch(`http://127.0.0.1:${relay.port}`)).text()).toBe(body);
      } finally {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
    }
  } finally {
    await relay.close();
  }
});
