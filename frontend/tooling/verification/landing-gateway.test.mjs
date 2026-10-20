import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { startLandingGateway } from './landing-gateway.mjs';

it.each(['', '/console'])(
  'maps public landing URLs with Console basePath %j and preserves HTTP errors',
  async (base) => {
    const upstream = createServer((request, response) => {
      if (request.url.endsWith('/missing.svg')) {
        response.writeHead(404);
        response.end();
      } else if (request.url.endsWith('/redirect')) {
        response.writeHead(308, { location: `${base}/landing-page/dung-thu` });
        response.end();
      } else response.end(request.url);
    });
    await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
    let gateway;
    try {
      gateway = await startLandingGateway(`http://127.0.0.1:${upstream.address().port}`, base);
      for (const [publicPath, expected] of [
        ['/landing-page/', `${base}/landing-page`],
        ['/landing-page/dung-thu?lang=en', `${base}/landing-page/dung-thu?lang=en`],
        ['/console/login', `${base}/login`],
        ['/api/support/trial-requests', '/api/support/trial-requests'],
      ]) {
        expect(await (await fetch(gateway.origin + publicPath)).text()).toBe(expected);
      }
      for (const [path, status, location] of [
        ['/', 302, '/landing-page/'],
        ['/landing-page?lang=en', 308, '/landing-page/?lang=en'],
        ['/landing-page/redirect', 308, '/landing-page/dung-thu'],
      ]) {
        const result = await fetch(gateway.origin + path, { redirect: 'manual' });
        expect(result.status).toBe(status);
        expect(result.headers.get('location')).toBe(location);
      }
      expect((await fetch(gateway.origin + '/landing-page/missing.svg')).status).toBe(404);
    } finally {
      await gateway?.stop();
      upstream.closeAllConnections();
      await new Promise((done) => upstream.close(done));
    }
  },
);
