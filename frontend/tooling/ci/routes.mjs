// Public-route browser smoke against the just-built app; no backend credentials or mocks.
import assert from 'node:assert/strict';
import { cleanupAll } from '../verification/cleanup.mjs';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startNextHost } from '../verification/server-host.mjs';
import { startPwaGateway, pwaGatewayAddress } from '../verification/pwa-gateway.mjs';
import { startLandingGateway } from '../verification/landing-gateway.mjs';
import { verifyLanding } from '../verification/landing-public.mjs';

process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
const app = process.argv[2];
const config = JSON.parse(await readFile('tooling/ci/config.json', 'utf8'));
if (!['pwa', 'console'].includes(app)) throw new Error('Expected a deployed web app');
if (app === 'pwa' && (!process.env.FE_HEADLESS_LIVE_URL || !process.env.FE_HEADLESS_PWA_GATEWAY_PORT))
  throw new Error('Public PWA verification requires its disposable backend and trusted guest gateway port');
const base = config.basePaths[app];
const directory = resolve(`test-results/ci/routes-${app}`);
await mkdir(directory, { recursive: true });
const hostEnv = {
  ...process.env,
  NODE_ENV: 'production',
  NEXT_PUBLIC_BASE_PATH: base,
  RECAPTCHA_SITE_KEY: config.recaptchaSiteKey,
  PWA_API_BASE_URL: config.backendOrigin,
  CONSOLE_API_BASE_URL: config.backendOrigin,
};
const path = app === 'console' ? `${base}/login` : `${base}/`;
const host = await startNextHost(app, { env: hostEnv, readyPath: path, port: Number(process.env.FE_ROUTES_PORT ?? 0) });
let browser;
let context;
let gateway;
let landingGateway;
let passed = false;
try {
  let origin = host.origin;
  if (app === 'console') {
    landingGateway = await startLandingGateway(origin, base);
    await verifyLanding({
      origin: landingGateway.origin,
      siteKey: config.recaptchaSiteKey,
      shots: resolve(process.env.RUNNER_TEMP || '/tmp', 'stayflow-console-landing-routes'),
    });
  }
  if (app === 'pwa') {
    gateway = await startPwaGateway(host.port, process.env.FE_HEADLESS_LIVE_URL);
    const address = pwaGatewayAddress(gateway);
    if (!address || typeof address === 'string') throw new Error('Missing public PWA gateway port');
    origin = `http://127.0.0.1:${address.port}`;
  }
  browser = await chromium.launch({
    headless: true,
    ...(process.env.FE_BROWSER_EXECUTABLE ? { executablePath: process.env.FE_BROWSER_EXECUTABLE } : {}),
  });
  context = await browser.newContext({ locale: 'vi-VN' });
  await context.tracing.start({ snapshots: true, screenshots: true, sources: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.name));
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400 && !url.pathname.startsWith('/api/'))
      errors.push(`${response.status()} ${url.pathname}`);
  });
  assert((await page.goto(origin + path)).ok());
  if (app === 'pwa') await page.getByRole('button', { name: 'Quét mã QR', exact: true }).waitFor();
  else if (app === 'console') {
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).waitFor();
    // The legacy Agency entrance opens the same Console form; Admin keeps its own.
    assert((await page.goto(`${origin}${base}/login/agency`)).ok());
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).waitFor();
    assert((await page.goto(`${origin}${base}/login/admin`)).ok());
    await page.getByRole('button', { name: 'Gửi mã xác minh', exact: true }).waitFor();
  }

  assert.deepEqual(errors, [], 'Public route or asset errors');
  await page.screenshot({ path: resolve(directory, 'page.png'), fullPage: true });
  passed = true;
  console.info(`Public browser route passed: ${base}`);
} finally {
  await cleanupAll(
    () => context?.tracing.stop(passed ? {} : { path: resolve(directory, 'trace.zip') }),
    () => browser?.close(),
    () => {
      gateway?.closeAllConnections();
      if (gateway) return new Promise((done) => gateway.close(done));
    },
    () => host.stop(),
    () => landingGateway?.stop(),
  );
}
