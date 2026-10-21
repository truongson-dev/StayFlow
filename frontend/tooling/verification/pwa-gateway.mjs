import { createServer, request } from 'node:http';

/** Mirrors production's shared /api gateway; every API response is from the disposable BE. */
export async function startPwaGateway(nextPort, backendUrl, { guest = true } = {}) {
  // Guest mutation Origin must match the exact port configured before the backend starts.
  // The Console shares this proxy implementation, but keeps its own independent listener.
  const port = guest ? Number(process.env.FE_HEADLESS_PWA_GATEWAY_PORT ?? 0) : 0;
  if (!Number.isInteger(port) || port < 0 || port > 65535 || (port !== 0 && port < 1024))
    throw new Error('Invalid PWA gateway port');
  const socketPath = guest ? process.env.FE_HEADLESS_PWA_GATEWAY_SOCKET : undefined;
  const server = createServer((incoming, outgoing) => {
    const target = new URL(
      incoming.url ?? '/',
      incoming.url?.startsWith('/api/') ? backendUrl : `http://127.0.0.1:${nextPort}`,
    );
    const upstream = request(
      target,
      { method: incoming.method, headers: { ...incoming.headers, host: target.host } },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      },
    );
    upstream.on('error', () => {
      outgoing.writeHead(502);
      outgoing.end();
    });
    incoming.on('aborted', () => upstream.destroy());
    incoming.pipe(upstream);
  });
  // Next development hydration uses HMR; forward its WebSocket through the same origin.
  server.on('upgrade', (incoming, socket, head) => {
    const upstream = request({
      hostname: '127.0.0.1',
      port: nextPort,
      path: incoming.url,
      headers: { ...incoming.headers, host: `127.0.0.1:${nextPort}` },
    });
    upstream.on('upgrade', (response, peer, upstreamHead) => {
      socket.write(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\n`);
      for (let index = 0; index < response.rawHeaders.length; index += 2) {
        socket.write(`${response.rawHeaders[index]}: ${response.rawHeaders[index + 1]}\r\n`);
      }
      socket.write('\r\n');
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) peer.write(head);
      socket.pipe(peer).pipe(socket);
      socket.on('error', () => peer.destroy());
      peer.on('error', () => socket.destroy());
      socket.on('close', () => peer.destroy());
      peer.on('close', () => socket.destroy());
    });
    upstream.on('error', () => socket.destroy());
    upstream.end();
  });
  await new Promise((done, reject) => {
    server.once('error', reject);
    const listening = () => {
      server.off('error', reject);
      done();
    };
    if (socketPath) server.listen(socketPath, listening);
    else server.listen(port, '127.0.0.1', listening);
  });
  return server;
}

/** A parent-owned relay preserves the trusted public origin while the child owns its Unix listener. */
export function pwaGatewayAddress(server) {
  const address = server.address();
  if (typeof address === 'string' && address === process.env.FE_HEADLESS_PWA_GATEWAY_SOCKET) {
    return { address: '127.0.0.1', family: 'IPv4', port: Number(process.env.FE_HEADLESS_PWA_GATEWAY_PORT) };
  }
  return address;
}
