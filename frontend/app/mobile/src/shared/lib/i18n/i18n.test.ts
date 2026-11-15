import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { createI18n, translate } from '@repo/shared/i18n';
import { mobileMessages } from './messages-en';
import { mobileMessagesKo } from './messages-ko';

const app = fileURLToPath(new URL('../../../../', import.meta.url).href);
const frontend = join(app, '../../');
/** Every feature's form problem copy: a form in any app may show it, so each catalog translates all of it. */
function featureFieldErrors(): string[] {
  const features = join(frontend, 'packages/features');
  return readdirSync(features, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/features/${entry.name}/model/field-errors.ts`)
    .filter((file) => existsSync(join(frontend, file)));
}
// Business copy the mobile app translates on behalf of a headless package.
const packageSources = [
  'packages/features/upload-task-attachment/evidence-selection.ts',
  'packages/features/manage-support-ticket/model/submission.ts',
  'packages/entities/notification/lib/notification-copy.ts',
  'packages/entities/process-map/lib/process-copy.ts',
  'packages/entities/session/lib/login-email-copy.ts',
  'packages/entities/task/lib/task-copy.ts',
  'packages/entities/task/lib/task-routing.ts',
  'packages/entities/staff/lib/activity-copy.ts',
  'packages/entities/support/lib/support-copy.ts',
  'packages/entities/access/model/subscription-gate.ts',
  'packages/entities/debt/model/debt-contact.ts',
  'packages/shared/lib/resend-cooldown.ts',
].map((file) => join(frontend, file));
// Form problem copy, some of it kept as plain strings: there every Vietnamese literal is a key.
const copyModules = new Set([
  join(frontend, 'packages/entities/access/model/subscription-gate.ts'),
  ...featureFieldErrors().map((file) => join(frontend, file)),
  join(frontend, 'packages/entities/checkin-group/lib/person-field-errors.ts'),
  join(frontend, 'packages/entities/debt/model/debt-contact.ts'),
]);
// Vietnamese literals that are not screen copy: an unused config fallback name and the Android channel
// name used only until app wiring renames it with the in-app language.
const allowed = new Set<string>([
  'app/mobile/src/app/config/runtime.ts Khách sạn',
  'app/mobile/src/shared/platform/push/channel.ts Thông báo nhân viên',
]);

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)],
  );
}
const sources = [...files(join(app, 'src')), ...files(join(app, 'app'))]
  .filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      !/\.test\.tsx?$|\/i18n\/messages-\w+\.ts$|-preview\.ts$|\/development-preview\//.test(file),
  )
  .concat(packageSources, [...copyModules]);
const vietnamese = /[À-ỹĐđ]/;
const translators = new Set(['t', 'translateApp', 'markText']);

/** Keys are literals passed to a translator, marked with `markText`, or `key` fields of a `Message`. */
function scan() {
  const keys = new Map<string, string>();
  const untranslated: string[] = [];
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const where = (node: ts.Node) =>
      `${relative(frontend, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    const isKey = (node: ts.Node) => {
      const parent = node.parent;
      if (ts.isCallExpression(parent) && parent.arguments[0] === node) {
        const callee = parent.expression;
        const name = ts.isIdentifier(callee)
          ? callee.text
          : ts.isPropertyAccessExpression(callee)
            ? callee.name.text
            : '';
        return translators.has(name);
      }
      // A Message literal has only `key` and `values`; other `key` fields (Android intent extras) are data.
      return (
        ts.isPropertyAssignment(parent) &&
        parent.initializer === node &&
        parent.name.getText() === 'key' &&
        parent.parent.properties.every((property) => ['key', 'values'].includes(property.name?.getText() ?? ''))
      );
    };
    function visit(node: ts.Node) {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        if (isKey(node) || (copyModules.has(file) && vietnamese.test(node.text)))
          keys.set(node.text.trim(), where(node));
        else if (vietnamese.test(node.text) && !allowed.has(`${relative(frontend, file)} ${node.text}`))
          untranslated.push(`${where(node)} ${node.text}`);
      } else if ((ts.isJsxText(node) || ts.isTemplateLiteralToken(node)) && vietnamese.test(node.text)) {
        untranslated.push(`${where(node)} ${node.text.trim()}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return { keys, untranslated };
}

const slots = (text: string) => [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();

describe('mobile catalogs', () => {
  const { keys, untranslated } = scan();

  it('leaves no Vietnamese copy outside the translators', () => {
    expect(untranslated).toEqual([]);
  });

  it('covers every source key in English and Korean', () => {
    const missing = [...keys].filter(
      ([key]) => !Object.hasOwn(mobileMessages, key) || !Object.hasOwn(mobileMessagesKo, key),
    );
    expect(missing.map(([key, at]) => `${at} ${key}`)).toEqual([]);
  });

  it('keeps English and Korean in parity without stale keys', () => {
    expect(Object.keys(mobileMessagesKo).sort()).toEqual(Object.keys(mobileMessages).sort());
    expect(Object.keys(mobileMessages).filter((key) => !keys.has(key))).toEqual([]);
  });

  it('keeps every slot and never leaves a translation empty', () => {
    for (const catalog of [mobileMessages, mobileMessagesKo]) {
      for (const [key, value] of Object.entries(catalog)) {
        expect(value.trim(), key).not.toBe('');
        expect(slots(value), key).toEqual(slots(key));
      }
    }
  });

  it('translates the gate button that returns a multi-hotel Owner to the hotel picker', () => {
    expect(mobileMessages['Đổi cơ sở']).toBe('Switch property');
    expect(mobileMessagesKo['Đổi cơ sở']).toBe('숙소 변경');
  });

  it('switches every catalog at runtime', async () => {
    const i18n = createI18n({ mobile: { en: mobileMessages, ko: mobileMessagesKo } });
    const key = 'Đang nghe kênh {0}';
    expect(translate(i18n, 'mobile', key, ['A'])).toBe('Đang nghe kênh A');
    await i18n.changeLanguage('en');
    expect(translate(i18n, 'mobile', key, ['A'])).toBe(mobileMessages[key]!.replace('{0}', 'A'));
    await i18n.changeLanguage('ko');
    expect(translate(i18n, 'mobile', key, ['A'])).toBe(mobileMessagesKo[key]!.replace('{0}', 'A'));
  });
});
