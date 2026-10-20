import { Agent, createServer, request } from 'node:http';
import { Buffer } from 'node:buffer';

// A test-only gateway keeps the real accepted upload response pending so Android navigation can be exercised.
export async function startUploadGateway(port, upstreamOrigin, delayMs = 6000) {
  const timers = new Set();
  const requests = new Set();
  const sockets = new Set();
  const agent = new Agent({ keepAlive: false });
  const gateway = createServer((incoming, outgoing) => {
    const origin = typeof upstreamOrigin === 'function' ? upstreamOrigin() : upstreamOrigin;
    if (!origin) {
      outgoing.writeHead(503);
      outgoing.end();
      return;
    }
    const url = new URL(incoming.url ?? '/', origin);
    const delayed =
      delayMs > 0 &&
      incoming.method === 'POST' &&
      /\/tasks\/[^/]+\/attachments$/.test(url.pathname) &&
      url.searchParams.get('purpose') === 'evidence';
    const upstream = request(
      url,
      { agent, method: incoming.method, headers: { ...incoming.headers, host: url.host } },
      (response) => {
        clearTimeout(headersDeadline);
        timers.delete(headersDeadline); // SSE then lives until its downstream closes.
        response.on('error', () => outgoing.destroy());
        if (!delayed) {
          outgoing.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(outgoing);
          return;
        }
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          if (outgoing.destroyed) return;
          timer = setTimeout(() => {
            timers.delete(timer);
            if (outgoing.destroyed) return;
            outgoing.writeHead(response.statusCode ?? 502, response.headers);
            outgoing.end(Buffer.concat(chunks));
          }, delayMs);
          timers.add(timer);
        });
      },
    );
    let timer;
    const headersDeadline = setTimeout(() => {
      timers.delete(headersDeadline);
      upstream.destroy(new Error('Gateway upstream timed out'));
    }, 15_000);
    timers.add(headersDeadline);
    requests.add(upstream);
    upstream.once('close', () => {
      requests.delete(upstream);
      clearTimeout(headersDeadline);
      timers.delete(headersDeadline);
    });
    upstream.on('socket', (socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
    });
    upstream.on('error', () => {
      if (outgoing.destroyed) return;
      if (outgoing.headersSent) {
        outgoing.destroy();
        return;
      }
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end();
    });
    const cancel = () => {
      clearTimeout(timer);
      timers.delete(timer);
      upstream.destroy();
    };
    incoming.on('aborted', cancel);
    outgoing.on('close', cancel);
    incoming.pipe(upstream);
  });
  await new Promise((done, reject) => {
    gateway.once('error', reject);
    gateway.listen(port, '127.0.0.1', () => {
      gateway.off('error', reject);
      done();
    });
  });
  let closing;
  return {
    port: gateway.address().port,
    close: () =>
      (closing ??= new Promise((done, reject) => {
        const deadline = setTimeout(() => reject(new Error('Gateway did not close within 1000ms')), 1000);
        const connections = [...requests, ...sockets].map(
          (connection) => new Promise((closed) => connection.once('close', closed)),
        );
        timers.forEach(clearTimeout);
        timers.clear();
        for (const upstream of requests) upstream.destroy();
        agent.destroy();
        for (const socket of sockets) socket.destroy();
        const listener = new Promise((closed) => gateway.close(closed));
        gateway.closeAllConnections();
        Promise.all([listener, ...connections]).then(() => {
          clearTimeout(deadline);
          done();
        }, reject);
      })),
  };
}
