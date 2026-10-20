/* global document */
/** Export the 16-page StayFlow product brochure from the built Console landing route. */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLandingGateway } from '../verification/landing-gateway.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..', 'app', 'console');
const OUT_DIR = resolve(APP, 'public/landing-page/brochure/assets/pdf');
const STANDALONE_APP = resolve(APP, '.next', 'standalone', 'app', 'console');
const TOTAL = 16;
const PREVIEW_DIR = process.env.BROCHURE_PREVIEW_DIR;
const buildConfig = JSON.parse(readFileSync(resolve(APP, '.next/required-server-files.json'), 'utf8')).config;
const CHROME_CANDIDATES = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

const waitForServer = async (url, timeoutMs = 30000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The local server is still starting.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 300));
  }
  throw new Error(`Server khong phan hoi tai ${url}`);
};

const findAvailablePort = () =>
  new Promise((resolvePort, rejectPort) => {
    const probe = createServer();
    probe.once('error', rejectPort);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (!address || typeof address === 'string') {
        probe.close();
        rejectPort(new Error('Khong tim duoc cong trong de xuat PDF'));
        return;
      }
      probe.close(() => resolvePort(address.port));
    });
  });

const langs = process.argv.slice(2).filter((value) => ['vi', 'en', 'ko'].includes(value));
const targets = langs.length ? langs : ['vi', 'en', 'ko'];

if (!existsSync(resolve(APP, '.next/BUILD_ID'))) {
  throw new Error('Chua co Console build. Chay `pnpm run build` truoc.');
}
mkdirSync(OUT_DIR, { recursive: true });
if (PREVIEW_DIR) mkdirSync(PREVIEW_DIR, { recursive: true });
cpSync(resolve(APP, 'public'), resolve(STANDALONE_APP, 'public'), { recursive: true, force: true });
cpSync(resolve(APP, '.next', 'static'), resolve(STANDALONE_APP, '.next', 'static'), { recursive: true, force: true });

const { chromium } = await import('playwright');
const executablePath = process.env.CHROME_PATH || CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
const port = await findAvailablePort();
const server = spawn(process.execPath, [resolve(STANDALONE_APP, 'server.js')], {
  cwd: STANDALONE_APP,
  stdio: 'ignore',
  detached: false,
  env: {
    ...process.env,
    HOSTNAME: '127.0.0.1',
    PORT: String(port),
    RECAPTCHA_SITE_KEY: process.env.RECAPTCHA_SITE_KEY || 'brochure-pdf-export-placeholder',
  },
});
const gateway = await startLandingGateway(`http://127.0.0.1:${port}`, buildConfig.basePath);
const BASE = `${gateway.origin}/landing-page/brochure`;
const stopServer = () => {
  try {
    server.kill('SIGTERM');
  } catch {
    // The local server has already stopped.
  }
};

process.on('exit', stopServer);
process.on('SIGINT', () => {
  stopServer();
  process.exit(130);
});

try {
  await waitForServer(BASE);
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    for (const lang of targets) {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      await page.goto(`${BASE}?pdf=1&lang=${lang}`, { waitUntil: 'networkidle' });
      await page.waitForFunction((count) => document.querySelectorAll('.print-sheet__page').length === count, TOTAL, {
        timeout: 30000,
      });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          [...document.querySelectorAll('.print-sheet img')].map(
            (image) =>
              image.complete ||
              new Promise((resolveImage) => {
                image.addEventListener('load', resolveImage, { once: true });
                image.addEventListener('error', resolveImage, { once: true });
              }),
          ),
        );
      });

      if (PREVIEW_DIR && lang === targets[0]) {
        await page.emulateMedia({ media: 'print' });
        const sheets = page.locator('.print-sheet__page');
        for (let index = 0; index < TOTAL; index += 1) {
          await sheets.nth(index).screenshot({
            path: resolve(PREVIEW_DIR, `page-${String(index + 1).padStart(2, '0')}.png`),
          });
        }
      }

      const file = resolve(OUT_DIR, `StayFlow-ho-so-san-pham-${lang}.pdf`);
      await page.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
      console.log(`  ✓ ${lang}: ${TOTAL} trang -> ${file}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  stopServer();
  await gateway.stop();
}
