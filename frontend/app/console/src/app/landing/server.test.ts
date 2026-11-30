import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { getServerSideProps } from './server';

afterEach(() => vi.unstubAllEnvs());

async function requestPage(path: string) {
  const server = createServer(async (req, res) => {
    // Next applies configured headers before invoking the page data loader.
    if (path.startsWith('download/')) res.setHeader('Content-Disposition', 'attachment');
    try {
      const result = await getServerSideProps({
        req: Object.assign(req, { cookies: {} }),
        res,
        params: { path: path.split('/').filter(Boolean) },
        query: {},
        resolvedUrl: `/landing-page/${path}`,
      });
      if (!res.writableEnded && 'props' in result) res.end(JSON.stringify(await result.props));
    } catch {
      res.statusCode = 500;
      res.end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture port');
    const response = await fetch(`http://127.0.0.1:${address.port}`, { signal: AbortSignal.timeout(5000) });
    return { status: response.status, headers: response.headers, body: await response.text() };
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done, reject) => server.close((error) => (error ? reject(error) : done())));
  }
}

describe('public landing request configuration', () => {
  it('reads the current runtime key on each request without a build value', async () => {
    for (const key of ['first-runtime-public-key', 'second-runtime-public-key']) {
      vi.stubEnv('RECAPTCHA_SITE_KEY', key);
      const result = await requestPage('dung-thu');
      expect(result.status).toBe(200);
      expect(JSON.parse(result.body)).toEqual({ captchaSiteKey: key });
      expect(result.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('rejects a missing key instead of offering an unprotected trial form', async () => {
    vi.stubEnv('RECAPTCHA_SITE_KEY', '');
    expect((await requestPage('dung-thu')).status).toBe(500);
  });

  it.each(['qr/missing.svg', 'download/missing', 'brochure/downloads/missing.pdf', 'assets/missing.js'])(
    'returns a real 404 for %s even without a configured key',
    async (path) => {
      vi.stubEnv('RECAPTCHA_SITE_KEY', '');
      const result = await requestPage(path);
      expect(result.status).toBe(404);
      expect(result.body).toBe('');
      expect(result.headers.has('content-disposition')).toBe(false);
    },
  );

  it('keeps unknown page paths available to the existing client NotFoundPage', async () => {
    vi.stubEnv('RECAPTCHA_SITE_KEY', 'runtime-public-key-placeholder');
    expect((await requestPage('unknown-page')).status).toBe(200);
  });
});
