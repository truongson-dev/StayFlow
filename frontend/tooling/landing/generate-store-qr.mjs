// Draws the QR image of every download link into public/qr. Run it after changing a store link in `officialStoreUrls`
// (packages/shared/config/store-urls.ts), which `STORE_URL` follows:
//   pnpm --filter @repo/console generate-store-qr
// The encoder is the one @di/ui already depends on and Vite is the Console's own, each resolved from the package that
// declares it, so nothing new is installed. The links load through Vite, which resolves the shared package TypeScript
// and its extensionless exports for this authoring utility.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const consoleRoot = new URL('../../app/console/', import.meta.url);
const { BarcodeFormat, EncodeHintType, QRCodeWriter } = createRequire(
  new URL('../../packages/ui/package.json', import.meta.url),
)('@zxing/library');
const { createServer } = await import(
  pathToFileURL(createRequire(new URL('package.json', consoleRoot)).resolve('vite')).href
);

const server = await createServer({
  root: fileURLToPath(consoleRoot),
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true },
});
let links;
try {
  links = await server.ssrLoadModule('/src/shared/landing-content/store-links.ts');
} finally {
  await server.close();
}
const { STORE_QR_FILE, STORE_URL } = links;

const outDir = new URL('public/landing-page/qr/', consoleRoot);
mkdirSync(outDir, { recursive: true });

const escapeXml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

for (const [kind, url] of Object.entries(STORE_URL)) {
  const matrix = new QRCodeWriter().encode(
    url,
    BarcodeFormat.QR_CODE,
    0,
    0,
    new Map([[EncodeHintType.CHARACTER_SET, 'UTF-8']]),
  );
  const width = matrix.getWidth();
  const height = matrix.getHeight();
  let cells = '';
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (matrix.get(x, y)) cells += `M${x} ${y}h1v1h-1z`;
    }
  }
  // `desc` records the encoded link so a test can tell when the image no longer matches STORE_URL.
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">` +
    `<desc>${escapeXml(url)}</desc>` +
    `<path fill="#fff" d="M0 0h${width}v${height}H0z"/><path fill="#000" d="${cells}"/></svg>\n`;
  writeFileSync(new URL(STORE_QR_FILE[kind], outDir), svg);
  console.log(`${STORE_QR_FILE[kind]}  ${svg.length} bytes  ${url}`);
}
