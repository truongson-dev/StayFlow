/**
 * Kiem tra toan ven brochure san pham StayFlow trong Console — chay: pnpm --filter @repo/console brochure:check
 * Khong phu thuoc package nao ngoai Node.
 *
 * Kiem 5 thu:
 *   1. File product-pages.tsx export du 16 trang
 *   2. Manifest pages/index.js khai bao du 16 trang, dung thu tu
 *   3. Moi asset goi qua asset('...') deu ton tai trong public/
 *   4. Khong hardcode duong dan "/assets/..." (se hong khi build duoi base)
 *   5. Khong con emoji trong noi dung trang (quy tac thiet ke: chi dung SVG line-icon)
 *
 * Thoat ma 1 neu co loi -> dung duoc trong CI.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CONSOLE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'console');
const SRC = path.join(CONSOLE, 'src', 'widgets', 'landing-brochure');
const PUBLIC = path.join(CONSOLE, 'public', 'landing-page', 'brochure');
const TOTAL = 16;
const PAGE_NAMES = [
  'ProductCover',
  'ProductContents',
  'ProductOverview',
  'ProductSurfaces',
  'ProductGuest',
  'ProductFrontDesk',
  'ProductStay',
  'ProductStaff',
  'ProductTasks',
  'ProductCommunication',
  'ProductOwner',
  'ProductPms',
  'ProductOperations',
  'ProductIntelligence',
  'ProductPlatform',
  'ProductContact',
];

let errors = 0;
let warnings = 0;
const fail = (m) => {
  console.error('  x ' + m);
  errors++;
};
const warn = (m) => {
  console.warn('  ! ' + m);
  warnings++;
};
const ok = (m) => console.log('  v ' + m);

/* ---- 1. File trang ---- */
console.log('\n[1/5] File trang TSX');
const sources = new Map();
const pagesFile = path.join(SRC, 'pages', 'product-pages.tsx');
if (!fs.existsSync(pagesFile)) fail('thieu pages/product-pages.tsx');
else {
  const text = fs.readFileSync(pagesFile, 'utf8');
  PAGE_NAMES.forEach((name, index) => {
    if (!text.includes(`export function ${name}`)) fail(`product-pages.tsx thieu export ${name}`);
    else sources.set(index + 1, text);
  });
  if (!text.includes('pg-canvas')) fail('product-pages.tsx thieu root .pg-canvas');
}
if (sources.size === TOTAL) ok(`du ${TOTAL} component trang`);

const noI18n = [...sources].filter(([, t]) => !t.includes('useLang')).map(([n]) => n);
if (noI18n.length) fail(`trang chua dung i18n LangContext: ${noI18n.join(', ')}`);
else ok('tat ca trang co i18n VI/EN/KO');

/* ---- 2. Manifest ---- */
console.log('\n[2/5] Manifest');
const manifestPath = path.join(SRC, 'pages', 'index.js');
if (!fs.existsSync(manifestPath)) {
  fail('thieu pages/index.js');
} else {
  const man = fs.readFileSync(manifestPath, 'utf8');
  const listed = [...man.matchAll(/\bn:\s*(\d+)/g)].map((m) => Number(m[1]));
  for (let i = 1; i <= TOTAL; i++) {
    if (!man.includes(PAGE_NAMES[i - 1])) fail(`manifest thieu ${PAGE_NAMES[i - 1]}`);
  }
  if (listed.length !== TOTAL) fail(`manifest co ${listed.length} muc, phai la ${TOTAL}`);
  else if (listed.some((v, i) => v !== i + 1)) fail('manifest sai thu tu trang');
  else ok(`du ${TOTAL} muc, dung thu tu`);
}

/* ---- 3 & 4. Duong dan asset ---- */
console.log('\n[3/5] Duong dan asset');
const srcFiles = [];
const walkSrc = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkSrc(p);
    else if (/\.[jt]sx?$/.test(e.name)) srcFiles.push(p);
  }
};
walkSrc(SRC);

const used = new Set();
let missing = 0;
for (const file of srcFiles) {
  const text = fs.readFileSync(file, 'utf8');
  /* Bat ca hai dang: asset('images/x.png') va chuoi 'images/x.png' khai bao
     trong bang du lieu roi moi truyen vao asset() (trang San pham dung cach nay). */
  for (const m of text.matchAll(/'((?:images|logos)\/[^']+)'/g)) {
    const rel = `assets/${m[1]}`;
    used.add(rel);
    if (!fs.existsSync(path.join(PUBLIC, rel))) {
      fail(`${path.relative(SRC, file)} tro toi file khong ton tai: ${rel}`);
      missing++;
    }
  }
  /* Product shots pass the image filename into <Shot>; Shot itself adds the
     images/ prefix through asset(). Keep these references inside the same gate. */
  for (const m of text.matchAll(/<Shot\s[\s\S]*?src="([^"]+)"/g)) {
    const rel = `assets/images/${m[1]}`;
    used.add(rel);
    if (!fs.existsSync(path.join(PUBLIC, rel))) {
      fail(`${path.relative(SRC, file)} tro toi file khong ton tai: ${rel}`);
      missing++;
    }
  }
}
if (!missing) ok(`${used.size} duong dan asset, tat ca ton tai`);

console.log('\n[4/5] Khong hardcode duong dan asset');
let hardcoded = 0;
for (const file of srcFiles) {
  if (file === path.join(SRC, 'assets.js')) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/["'`]\/assets\//g)) {
    fail(`${path.relative(SRC, file)} hardcode "${m[0].slice(1)}..." — phai dung asset()`);
    hardcoded++;
  }
}
if (!hardcoded) ok('moi asset deu di qua helper asset()');

/* ---- 5. Emoji trong noi dung trang ---- */
console.log('\n[5/5] Khong dung emoji trong trang');
// Variation selectors are intentionally included with the emoji ranges for this content gate.
// eslint-disable-next-line no-misleading-character-class
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
let emoji = 0;
for (const [n, text] of sources) {
  if (EMOJI.test(text)) {
    fail(`trang ${n} con emoji — quy tac: chi dung SVG line-icon`);
    emoji++;
  }
}
if (!emoji) ok('khong co emoji, icon deu la SVG net mong');

/* ---- Asset mo coi (chi canh bao) ---- */
const walkPub = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkPub(p, out);
    else out.push(path.relative(PUBLIC, p).split(path.sep).join('/'));
  }
  return out;
};
for (const rel of walkPub(path.join(PUBLIC, 'assets'))) {
  /* assets/pdf/* la ban tai ve do `npm run pdf` sinh ra, duoc goi tu thanh
     cong cu (Header.jsx) theo ngon ngu dang chon chu khong tu trang nao —
     bo qua de khong bao dong gia. */
  if (rel.startsWith('assets/pdf/')) continue;
  if (!used.has(rel)) warn(`khong trang nao dung: ${rel}`);
}

/* ---- Ket luan ---- */
console.log('\n' + '-'.repeat(46));
if (errors) {
  console.error(`  ${errors} loi, ${warnings} canh bao\n`);
  process.exit(1);
}
console.log(`  Tat ca dat. ${warnings} canh bao.\n`);
