import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import ts from 'typescript';
import { uiCatalogs } from './catalog';

const slots = (text: string) => [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();

function sourceKeys(): Set<string> {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = (directory: string): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)],
    );
  const keys = new Set<string>();
  for (const file of files(root).filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
        const key = node.arguments[0];
        if (key && ts.isStringLiteral(key)) keys.add(key.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return keys;
}

/**
 * The permission resource, action and summary labels: `@repo/entities/access` translates them through this catalog.
 * Only top-level constants are read, so the code inside the functions (Intl options and the like) is not mistaken for copy.
 */
function permissionLabels(): Set<string> {
  const labels = new Set<string>();
  for (const name of ['permission-label.ts', 'permission-summary.ts']) {
    const file = fileURLToPath(new URL(`../../../entities/access/model/${name}`, import.meta.url));
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.initializer)) labels.add(node.initializer.text);
      if (ts.isArrayLiteralExpression(node)) {
        for (const element of node.elements) if (ts.isStringLiteral(element)) labels.add(element.text);
      }
      ts.forEachChild(node, visit);
    };
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (
          declaration.initializer &&
          ts.isStringLiteral(declaration.initializer) &&
          name === 'permission-summary.ts'
        ) {
          labels.add(declaration.initializer.text);
        }
        if (declaration.initializer && !ts.isArrowFunction(declaration.initializer)) visit(declaration.initializer);
      }
    }
  }
  labels.delete('');
  return labels;
}

describe('shared UI copy', () => {
  // Repository-wide AST parsing can exceed the unit-test default on shared CI runners.
  it('translates every literal shared components render', () => {
    const keys = [...sourceKeys()];
    for (const catalog of Object.values(uiCatalogs)) {
      expect(keys.filter((key) => !Object.hasOwn(catalog, key))).toEqual([]);
    }
  }, 30_000);

  it('translates every permission resource and action label', () => {
    const labels = permissionLabels();
    expect(labels.has('Hủy nhận phòng')).toBe(true);
    expect(labels.has('Quyền khác')).toBe(true);
    expect(labels.has('Thu chi')).toBe(true);
    for (const catalog of Object.values(uiCatalogs)) {
      expect([...labels].filter((label) => !Object.hasOwn(catalog, label))).toEqual([]);
    }
  });

  it('keeps English and Korean in parity with every interpolation slot', () => {
    expect(Object.keys(uiCatalogs.ko).sort()).toEqual(Object.keys(uiCatalogs.en).sort());
    for (const catalog of Object.values(uiCatalogs)) {
      for (const [key, text] of Object.entries(catalog)) {
        expect(text.trim(), key).not.toBe('');
        expect(slots(text), key).toEqual(slots(key));
      }
    }
  });
});
