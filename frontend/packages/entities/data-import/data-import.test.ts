import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  dataImportPaths,
  IMPORT_MAX_FILE_BYTES,
  importColumnTitle,
  importColumnTitles,
  importableSheets,
  importSheetPermissions,
  importSheets,
  importReportSchema,
  importRowReason,
  importSheetTitle,
  importSheetColumnsMissing,
  importSheetNotAllowed,
  importSheetTitles,
} from './index';

const backendRoot = fileURLToPath(
  new URL('../../../../backend/src/main/kotlin/com/diid/stayflow/dataimport', import.meta.url),
);
const backend = (file: string) => readFileSync(join(backendRoot, file), 'utf8');
const backendSources = (directory = backendRoot): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? backendSources(join(directory, entry.name))
      : entry.name.endsWith('.kt')
        ? [readFileSync(join(directory, entry.name), 'utf8')]
        : [],
  );

describe('data import entity', () => {
  it('names every sheet and column the backend defines, with the same titles', () => {
    const source = backend('domain/model/ImportSheet.kt');
    const sheets = [...source.matchAll(/^\s+([A-Z_]+)\("([^"]+)",\s*"/gm)].map((m) => [m[1], m[2]]);
    const columns = [...source.matchAll(/^\s+([A-Z_]+)\(\s*ImportSheet\.[A-Z_]+,\s*"([^"]+)",/gm)].map((m) => [
      m[1],
      m[2],
    ]);
    expect(sheets.length).toBe(5);
    expect(columns.length).toBeGreaterThan(25);
    expect(Object.fromEntries(sheets)).toEqual(
      Object.fromEntries(Object.entries(importSheetTitles).map(([key, title]) => [key, title.key])),
    );
    expect(Object.fromEntries(columns)).toEqual(
      Object.fromEntries(Object.entries(importColumnTitles).map(([key, title]) => [key, title.key])),
    );
  });

  it('asks for exactly the permissions the backend checks for each sheet', () => {
    const source = backend('application/service/ImportAccess.kt');
    const codes = (text: string) => [...text.matchAll(/"([a-z_]+\.[a-z_]+\.[a-z_]+)"/g)].map((m) => m[1]!);
    const catalog = codes(source.split('private val propertyCatalog =')[1]!.split('fun of(')[0]!);
    const branches = source
      .split('fun of(')[1]!
      .split('val all')[0]!
      .split(/ImportSheet\.(?=[A-Z_]+ ->)/)
      .slice(1);
    expect(branches.length).toBe(importSheets.length);
    const expected = Object.fromEntries(
      branches.map((branch) => [
        branch.split(' ->')[0],
        [...(branch.includes('propertyCatalog') ? catalog : []), ...codes(branch)],
      ]),
    );
    expect(Object.fromEntries(Object.entries(importSheetPermissions).map(([k, v]) => [k, [...v]]))).toEqual(expected);
  });

  it('lets a person import exactly the sheets whose rights they hold', () => {
    const holding = (permissions: readonly string[]) => (permission: string) => permissions.includes(permission);
    expect(importableSheets(holding(Object.values(importSheetPermissions).flat()))).toEqual([...importSheets]);
    expect(importableSheets(holding([]))).toEqual([]);
    expect(importableSheets(holding(importSheetPermissions.ITEMS))).toEqual(['ITEMS']);
    const starter = Object.entries(importSheetPermissions)
      .filter(([sheet]) => sheet !== 'ITEMS' && sheet !== 'SUPPLIERS')
      .flatMap(([, permissions]) => permissions);
    expect(importableSheets(holding([...starter, 'inventory.item.read', 'inventory.supplier.read']))).toEqual([
      'FLOORS',
      'ROOM_TYPES',
      'ROOMS',
    ]);
  });

  it('shows an unknown sheet or column without leaking its key', () => {
    expect(importSheetTitle('ROOMS')).toEqual({ key: 'Phòng' });
    expect(importSheetTitle('SOMETHING_NEW')).toEqual({ key: 'Sheet khác' });
    expect(importColumnTitle('PRICE_OVERNIGHT')).toEqual({ key: 'Giá qua đêm' });
    expect(importColumnTitle('SOMETHING_NEW')).toBeNull();
    expect(importColumnTitle(null)).toBeNull();
    expect(importColumnTitle('toString')).toBeNull();
  });

  it('reads a report with and without reason details', () => {
    const report = importReportSchema.parse({
      applied: false,
      add: 1,
      change: 0,
      unchanged: 2,
      error: 1,
      errors: [
        {
          sheet: 'ROOMS',
          row: 4,
          code: 'DATA_IMPORT_REFERENCE_MISSING',
          column: 'ROOM_ROOM_TYPE',
          params: { value: 'DLY' },
        },
        { sheet: 'ITEMS', row: 3, code: 'DATA_IMPORT_DUPLICATE_IN_FILE', column: null, params: null },
      ],
      rows: [{ sheet: 'FLOORS', number: 2, cells: { FLOOR_CODE: 'T1' } }],
      readRows: [
        { sheet: 'FLOORS', number: 2, cells: { FLOOR_CODE: 'T1' } },
        { sheet: 'ROOMS', number: 4, cells: { ROOM_CODE: '101', ROOM_ROOM_TYPE: 'DLY' } },
      ],
      skipped: [{ name: 'Ghi chú', code: 'DATA_IMPORT_SHEET_UNKNOWN' }],
    });
    expect(report.errors[0]?.params).toEqual({ value: 'DLY' });
    expect(report.readRows).toHaveLength(2);
    expect(importReportSchema.safeParse({ ...report, readRows: undefined }).success).toBe(false);
    expect(importReportSchema.safeParse({ ...report, add: -1 }).success).toBe(false);
  });

  it('words each row refusal in plain Vietnamese and names the column to fix', () => {
    const translate = (message: { key: string }) => message.key;
    const reason = (code: string, column?: string, params?: Record<string, string | number>) =>
      importRowReason({ sheet: 'ROOMS', row: 3, code, column, params }, translate);
    expect(reason('DATA_IMPORT_REFERENCE_MISSING', 'ROOM_ROOM_TYPE', { value: 'DLY' })).toEqual({
      key: '{0} {1} chưa có',
      values: ['Hạng phòng', 'DLY'],
    });
    expect(reason('DATA_IMPORT_REQUIRED_VALUE', 'PRICE_OVERNIGHT')).toEqual({
      key: '{0} bị trống',
      values: ['Giá qua đêm'],
    });
    expect(reason('DATA_IMPORT_DUPLICATE_IN_FILE', undefined, { firstRow: 2 })).toEqual({
      key: 'Trùng với dòng {0} trong file',
      values: ['2'],
    });
    expect(reason('PROPERTY_INVALID_INPUT', 'FLOOR_ORDER')).toEqual({ key: '{0} chưa hợp lệ', values: ['Thứ tự'] });
    expect(reason('INVENTORY_SOMETHING_NEW').key).toBe('Dòng này chưa hợp lệ');
  });

  it('words only row codes the backend emits and shares its file size limit', () => {
    const reasons = readFileSync(fileURLToPath(new URL('./lib/import-row-reason.ts', import.meta.url)), 'utf8');
    const emitted = backendSources().join('\n');
    const codes = [...reasons.matchAll(/'(DATA_IMPORT_[A-Z_]+)'/g)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(8);
    for (const code of codes) expect(emitted, code).toContain(`"${code}"`);
    expect(emitted).toContain(`"${importSheetNotAllowed}"`);
    expect(emitted).toContain(`"${importSheetColumnsMissing}"`);
    expect(backend('domain/model/ImportRows.kt')).toContain(
      `MAX_FILE_BYTES = ${IMPORT_MAX_FILE_BYTES / (1024 * 1024)}L * 1024 * 1024`,
    );
  });

  it('builds the endpoints under the accommodation', () => {
    expect(dataImportPaths.template('a/b')).toBe('/api/dataimport/accommodations/a%2Fb/template');
    expect(dataImportPaths.preview('h')).toBe('/api/dataimport/accommodations/h/preview');
    expect(dataImportPaths.apply('h')).toBe('/api/dataimport/accommodations/h/apply');
    expect(dataImportPaths.readFile('h')).toBe('/api/dataimport/accommodations/h/read-file');
  });
});
