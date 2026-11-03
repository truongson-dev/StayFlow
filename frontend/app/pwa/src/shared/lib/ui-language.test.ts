import { afterEach, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import ts from 'typescript';
import { formatTime } from './format-time';
import { translateGuest, uiI18n } from './ui-language';
import { uiMessages } from './ui-messages';
import { uiMessagesKo } from './ui-messages-ko';

const catalogs = { en: uiMessages, ko: uiMessagesKo };
const vietnamese = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const slots = (text: string) => [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();

afterEach(() => uiI18n.changeLanguage('vi'));

it('switches every translation live and keeps backend text untranslated', async () => {
  expect(translateGuest('en', 'Yêu cầu ({0})', 3)).toBe('Requests (3)');
  expect(translateGuest('ko', 'Hủy yêu cầu')).toBe('요청 취소');
  expect(translateGuest('vi', 'Hủy yêu cầu')).toBe('Hủy yêu cầu');
  expect(translateGuest('en', 'Khách sạn Biển Xanh')).toBe('Khách sạn Biển Xanh');
  await uiI18n.changeLanguage('ko');
  expect(uiI18n.t('Thử lại', { ns: 'ui' })).toBe('다시 시도');
});

it('gives a count of one its own singular copy (R7-pwa-01)', () => {
  expect(translateGuest('en', 'Xem 1 yêu cầu đang xử lý', 1)).toBe('View 1 request in progress');
  expect(translateGuest('en', 'Xem {0} yêu cầu đang xử lý', 2)).toBe('View 2 requests in progress');
  expect(translateGuest('en', '1 món', 1)).toBe('1 item');
  expect(translateGuest('ko', 'Chọn cách thanh toán để đặt hàng.')).toBe('주문하려면 결제 방법을 선택하세요.');
});

it('formats times in the active language as HH:mm dd/MM/yyyy (R5-10)', () => {
  const at = '2026-09-24T08:05:00Z';
  expect(formatTime(at, 'vi', 'Asia/Ho_Chi_Minh')).toBe('15:05 24/09/2026');
  expect(formatTime(at, 'en', 'Asia/Ho_Chi_Minh')).toBe('15:05 24/09/2026');
  // Korean keeps its own date order.
  expect(formatTime(at, 'ko', 'Asia/Ho_Chi_Minh')).not.toBe(formatTime(at, 'vi', 'Asia/Ho_Chi_Minh'));
});

it('translates every key into English and Korean with the same slots', () => {
  expect(Object.keys(uiMessagesKo).sort()).toEqual(Object.keys(uiMessages).sort());
  for (const catalog of Object.values(catalogs)) {
    for (const [key, text] of Object.entries(catalog)) {
      expect(text.trim(), key).not.toBe('');
      expect(slots(text), key).toEqual(slots(key));
    }
  }
});

it('covers every Vietnamese literal used by guest screens', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  function files(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)],
    );
  }
  const sources = files(root).filter(
    (file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts') && !/ui-messages(-ko)?\.ts$/.test(file),
  );
  const missing = new Set<string>();
  const untranslated = new Set<string>();
  for (const file of sources) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    function visit(node: ts.Node) {
      // A key reaches the screen through `t(...)`, `translateGuest(locale, ...)` or a label map translated at render.
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const key =
          node.expression.text === 't'
            ? node.arguments[0]
            : node.expression.text === 'translateGuest'
              ? node.arguments[1]
              : undefined;
        if (key && ts.isStringLiteral(key) && !Object.hasOwn(uiMessages, key.text.trim())) missing.add(key.text.trim());
      }
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && vietnamese.test(node.text)) {
        if (!Object.hasOwn(uiMessages, node.text.trim())) missing.add(node.text.trim());
      }
      // Glued templates and bare JSX text cannot be translated as one sentence.
      if ((ts.isTemplateExpression(node) || ts.isJsxText(node)) && vietnamese.test(node.getText())) {
        untranslated.add(`${file}: ${node.getText().trim()}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect([...missing]).toEqual([]);
  expect([...untranslated]).toEqual([]);
});
