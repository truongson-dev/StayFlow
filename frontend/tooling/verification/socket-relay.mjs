import { createServer, connect } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isClientReport, readClientReportKind } from './client-reports.mjs';

/** Keep a public port bound while successive child fixtures listen on a private Unix socket. */
export async function startSocketRelay({ port = 0, hostname = '127.0.0.1' } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'stayflow-socket-'));
  const path = join(directory, 'upstream.sock');
  const sockets = new Set();
  const server = createServer((socket) => {
    const upstream = connect(path);
    for (const peer of [socket, upstream]) {
      sockets.add(peer);
      peer.once('close', () => sockets.delete(peer));
    }
    socket.on('error', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
    socket.on('close', () => upstream.destroy());
    upstream.on('close', () => socket.destroy());
    socket.pipe(upstream).pipe(socket);
  });
  const close = async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((done) => server.close(done));
    await rm(directory, { recursive: true, force: true });
  };
  try {
    await new Promise((done, reject) => {
      server.once('error', reject);
      server.listen(port, hostname, () => {
        server.off('error', reject);
        done();
      });
    });
    return { port: server.address().port, path, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * Child fixtures bind the Unix endpoint while their parent continuously owns the browser-facing port.
 * With `reports`, the app's client-error reports are answered here and their kinds pushed to it, so the fixture's own
 * handler never sees them; without it they reach that handler like any other request.
 */
export function listenExtensionFixture(server, origin, { reports } = {}) {
  const path = process.env.FE_EXTENSION_FIXTURE_SOCKET;
  if (reports) {
    const handlers = server.listeners('request');
    server.removeAllListeners('request');
    server.on('request', async (request, response) => {
      if (!isClientReport(request.method, new URL(request.url, origin).pathname))
        return handlers.forEach((handler) => handler.call(server, request, response));
      let body = '';
      for await (const chunk of request) body += chunk;
      reports.push(readClientReportKind(body));
      response.statusCode = 204;
      response.end();
    });
  }
  return new Promise((done, reject) => {
    server.once('error', reject);
    const listening = () => {
      server.off('error', reject);
      done();
    };
    if (path) server.listen(path, listening);
    else server.listen(Number(new URL(origin).port), 'localhost', listening);
  });
}
