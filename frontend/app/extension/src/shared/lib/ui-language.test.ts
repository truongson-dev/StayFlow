import { afterEach, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import ts from 'typescript';
import { translateCount, translateMessage, translateUi } from './ui-language';
import { uiMessages } from './ui-messages';
import { uiMessagesKo } from './ui-messages-ko';

afterEach(() => vi.unstubAllGlobals());
it('preserves dynamic values and whitespace without treating values as translation keys', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  expect(translateUi('Phòng {0}', 'Phòng {0}')).toBe('Room Phòng {0}');
  expect(translateUi(' Đã cập nhật · ')).toBe(' Updated · ');
  expect(translateUi('A backend-supplied name')).toBe('A backend-supplied name');
  expect(translateUi(undefined)).toBeUndefined();
  expect(translateUi(null)).toBeNull();
});
it('restores Vietnamese without remapping backend content', () => {
  vi.stubGlobal('localStorage', { getItem: () => 'vi' });
  expect(translateUi('Phòng {0}', '101')).toBe('Phòng 101');
  expect(translateUi('  Chỉnh sửa ')).toBe('  Chỉnh sửa ');
});
it('switches every language, counts and nested messages from the same keys', () => {
  const nested = { key: 'Khôi phục thất bại: {0} — sẽ thử lại', values: [{ key: 'Không đọc được phòng nào từ lưới' }] };
  vi.stubGlobal('localStorage', { getItem: () => 'ko' });
  expect(translateUi('Phòng {0}', '101')).toBe(uiMessagesKo['Phòng {0}']!.replace('{0}', '101'));
  expect(translateMessage(nested)).toBe(
    uiMessagesKo['Khôi phục thất bại: {0} — sẽ thử lại']!.replace(
      '{0}',
      uiMessagesKo['Không đọc được phòng nào từ lưới']!,
    ),
  );
  vi.stubGlobal('localStorage', { getItem: () => 'en' });
  expect(translateCount('{0} giờ', 1)).toBe('1 hour');
  expect(translateCount('{0} giờ', 3)).toBe('3 hours');
  vi.stubGlobal('localStorage', { getItem: () => 'vi' });
  expect(translateCount('{0} giờ', 1)).toBe('1 giờ');
  expect(translateMessage(nested)).toBe('Khôi phục thất bại: Không đọc được phòng nào từ lưới — sẽ thử lại');
});
it('keeps the same keys, every interpolation slot and nonempty copy in English and Korean', () => {
  const slots = (text: string) => [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();
  expect(Object.keys(uiMessagesKo).sort()).toEqual(Object.keys(uiMessages).sort());
  for (const catalog of [uiMessages, uiMessagesKo]) {
    for (const [key, text] of Object.entries(catalog)) {
      expect(text.trim(), key).not.toBe('');
      expect(slots(text), key).toEqual(slots(key));
    }
  }
});
it('covers every Vietnamese literal and translation key used by the extension and its PMS, support, inbox, booking and label packages', () => {
  const root = fileURLToPath(new URL('../../../../../', import.meta.url));
  const scanned = [
    'app/extension/src',
    'packages/features/sync-pms',
    'packages/entities/pms',
    'packages/features/manage-support-ticket',
    'packages/entities/notification',
    'packages/entities/task/lib',
    'packages/entities/staff/lib',
    'packages/entities/support/lib',
    'packages/entities/booking/lib',
  ];
  // Every feature's field errors: the desk can show any form problem a shared feature words.
  const featureFieldErrors = readdirSync(join(root, 'packages/features')).flatMap((feature) => {
    const model = join(root, 'packages/features', feature, 'model');
    return existsSync(model)
      ? readdirSync(model)
          .filter((name) => /field-errors\.ts$/.test(name))
          .map((name) => join(model, name))
      : [];
  });
  const internal = new Set([
    // Diagnostics that never reach the screen; the UI maps them to its own copy.
    'Không phát được âm thanh thông báo',
    // Field labels DiAgent looks for on a PMS screen to mask what they label before any model call: read, never shown.
    'khách hàng',
    'tên khách',
    'tên khách hàng',
    'họ tên',
    'họ và tên',
    'người đặt',
    'người liên hệ',
    'liên hệ',
    'người tạo',
    'người nhận',
    'người thu',
    'người bán',
    'nhân viên',
    'thu ngân',
    'tên gian hàng',
  ]);
  const translators: Record<string, number> = { translateUi: 0, translateCount: 0, translateIn: 1, phrase: 0 };
  const vietnamese = /[À-ỹđĐ]/;
  function files(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)],
    );
  }
  const missing = new Set<string>();
  const require = (text: string) => {
    const key = text.trim();
    if (key && !internal.has(key) && !Object.hasOwn(uiMessages, key)) missing.add(key);
  };
  const literals = (node: ts.Node): string[] =>
    ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
      ? [node.text]
      : ts.isConditionalExpression(node)
        ? [...literals(node.whenTrue), ...literals(node.whenFalse)]
        : ts.isParenthesizedExpression(node)
          ? literals(node.expression)
          : [];
  for (const file of [
    ...new Set([
      ...scanned.flatMap((directory) => files(join(root, directory))),
      ...featureFieldErrors,
      join(root, 'packages/entities/checkin-group/lib/person-field-errors.ts'),
      join(root, 'packages/entities/access/model/subscription-gate.ts'),
      join(root, 'packages/entities/debt/model/debt-contact.ts'),
    ]),
  ].filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|ui-messages/.test(file))) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text in translators) {
        const argument = node.arguments[translators[node.expression.text]!];
        for (const key of argument ? literals(argument) : []) {
          require(key);
          if (node.expression.text === 'translateCount') require(key.replace('{0}', '1'));
        }
      }
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) &&
        vietnamese.test(node.text)
      )
        require(node.text);
      if (ts.isTemplateExpression(node) && vietnamese.test(node.getText())) missing.add(node.getText());
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect([...missing]).toEqual([]);
});
