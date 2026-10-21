// Loopback-only public path mapping for browser fixtures and brochure export.
import { createServer, request } from 'node:http';

export async function startLandingGateway(origin, basePath) {
  const server = createServer((incoming, response) => {
    const url = new URL(incoming.url, origin);
    if (url.pathname === '/landing-page') {
      response.writeHead(308, { location: `/landing-page/${url.search}` });
      response.end();
      return;
    }
    if (url.pathname === '/') {
      response.writeHead(302, { location: `/landing-page/${url.search}` });
      response.end();
      return;
    }
    if (url.pathname.startsWith('/landing-page/')) {
      url.pathname = `${basePath}/landing-page${url.pathname.slice('/landing-page'.length)}`;
      if (url.pathname === `${basePath}/landing-page/`) url.pathname = `${basePath}/landing-page`;
    } else if (!basePath && /^\/console(?:\/|$)/.test(url.pathname)) {
      url.pathname = url.pathname.slice('/console'.length) || '/';
    }
    const upstream = request(url, { method: incoming.method, headers: incoming.headers }, (result) => {
      const headers = { ...result.headers };
      if (basePath && headers.location?.startsWith(`${basePath}/landing-page`)) {
        headers.location = headers.location.slice(basePath.length);
      }
      response.writeHead(result.statusCode, headers);
      result.pipe(response);
    });
    upstream.setTimeout(30_000, () => upstream.destroy(new Error('Public fixture upstream timed out')));
    upstream.on('error', () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
    incoming.pipe(upstream);
  });
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    stop: async () => {
      server.closeAllConnections();
      await new Promise((done, reject) => server.close((error) => (error ? reject(error) : done())));
    },
  };
}
