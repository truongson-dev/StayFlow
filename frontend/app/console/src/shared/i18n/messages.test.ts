import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import ts from 'typescript';
import { translate } from '@repo/shared/i18n';
import { consoleI18n, consoleNamespace } from './index';
import { messages } from './messages';

const vietnamese = /[À-ỹĐđ]/;
const slots = (text: string) => [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    // Landing retains its independent VI/EN/KO catalogs and content-parity tests.
    entry.isDirectory() && (entry.name === 'landing' || entry.name.startsWith('landing-'))
      ? []
      : entry.isDirectory()
        ? sources(join(directory, entry.name))
        : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && entry.name !== 'messages.ts'
          ? [join(directory, entry.name)]
          : [],
  );
}

/** Every feature's field-error copy (model/field-errors.ts of each feature package): each app catalog translates it. */
function featureFieldErrors(frontend: string): string[] {
  const features = join(frontend, 'packages/features');
  return readdirSync(features, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/features/${entry.name}/model/field-errors.ts`)
    .filter((file) => existsSync(join(frontend, file)));
}

/** Finds copy the catalog cannot translate: unknown keys, bare Vietnamese literals and glued sentences. */
function untranslated() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const frontend = fileURLToPath(new URL('../../../../../', import.meta.url));
  // Shared label modules the Console renders through `message`.
  const packages = [
    'packages/entities/support/lib/support-copy.ts',
    'packages/entities/data-import/lib/import-labels.ts',
    'packages/entities/data-import/lib/import-row-reason.ts',
    'packages/entities/access/model/subscription-gate.ts',
    'packages/entities/subscription/model/subscription-capacity.ts',
    'packages/entities/subscription/model/subscription-plan-view.ts',
    'packages/entities/subscription/model/subscription-request-state.ts',
    'packages/entities/booking/lib/booking-copy.ts',
    'packages/entities/folio/lib/folio-accounts.ts',
    'packages/entities/session/lib/password-copy.ts',
    'packages/features/check-in-stay/model/person-field-errors.ts',
    'packages/entities/checkin-group/lib/person-field-errors.ts',
    'packages/shared/lib/resend-cooldown.ts',
    'packages/features/configure-room-rate/model/field-copy.ts',
  ]
    .concat(featureFieldErrors(frontend))
    .map((file) => join(frontend, file));
  const found = new Set<string>();
  for (const file of [...sources(root), ...packages]) {
    const name = file.startsWith(root) ? file.slice(root.length) : file.slice(frontend.length);
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const visit = (node: ts.Node) => {
      // The vocabulary a DiFlow step name is searched with (`words(...)`, `compounds`) is matched, never shown.
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'words') return;
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'compounds') return;
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
        const key = node.arguments[0];
        if (key && ts.isStringLiteralLike(key) && !Object.hasOwn(messages, key.text.trim()))
          found.add(`${name}: ${key.text}`);
      }
      if (ts.isStringLiteralLike(node) && vietnamese.test(node.text) && !Object.hasOwn(messages, node.text.trim()))
        found.add(`${name}: ${node.text}`);
      if (
        (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) &&
        vietnamese.test(node.text)
      )
        found.add(`${name}: template ${node.text}`);
      if (ts.isJsxText(node) && vietnamese.test(node.text)) found.add(`${name}: JSX ${node.text.trim()}`);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return [...found];
}

describe('Console catalog', () => {
  // Parsing the whole Console source takes well over the default 5s on a busy CI runner.
  it('covers every translation key and Vietnamese literal in Console source', () => {
    expect(untranslated()).toEqual([]);
  }, 30_000);

  it('gives every key an English and Korean entry with the same slots', () => {
    for (const [key, entry] of Object.entries(messages)) {
      expect(key.trim(), key).toBe(key);
      for (const text of [entry.en, entry.ko]) {
        expect(text.trim(), key).not.toBe('');
        expect(slots(text), key).toEqual(slots(key));
      }
    }
  });

  it('follows the active language and passes hotel data through', async () => {
    const i18n = consoleI18n.cloneInstance();
    await i18n.changeLanguage('ko');
    expect(translate(i18n, consoleNamespace, 'Gửi lại mã sau {0}s', [30])).toBe('30초 후 코드 재전송');
    await i18n.changeLanguage('en');
    expect(translate(i18n, consoleNamespace, 'Gửi lại mã sau {0}s', [30])).toBe('Resend code in 30s');
    expect(translate(i18n, consoleNamespace, 'Khách sạn Biển Xanh')).toBe('Khách sạn Biển Xanh');
    await i18n.changeLanguage('vi');
    expect(translate(i18n, consoleNamespace, 'Gửi lại mã sau {0}s', [30])).toBe('Gửi lại mã sau 30s');
  });
});
