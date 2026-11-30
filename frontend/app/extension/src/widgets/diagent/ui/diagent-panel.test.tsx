import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { DataColumn } from '@di/ui';
import type { PmsAgentActivity, PmsSyncState } from '@repo/features/sync-pms';

type Table = { label: string; columns: DataColumn<never>[]; rows: readonly never[] };
const tables: Table[] = [];

vi.mock('@di/ui', () => {
  const box = ({ children }: { children?: ReactNode }) => createElement('div', null, children);
  const icon = () => null;
  return {
    Bed: icon,
    Building: icon,
    Check: icon,
    CheckCircle: icon,
    Globe: icon,
    Info: icon,
    Layers: icon,
    ShieldCheck: icon,
    Spinner: icon,
    Button: box,
    Card: box,
    InfoCallout: box,
    StageSteps: box,
    Text: box,
    ToastNotice: box,
    XStack: box,
    YStack: box,
    /** Renders each cell the way the shared table does, and keeps the columns for the layout checks. */
    DataTable: ({ label, columns, rows }: Table) => {
      tables.push({ label, columns, rows });
      return createElement(
        'section',
        { 'aria-label': label },
        createElement(
          'header',
          null,
          columns.map((column) => createElement('b', { key: column.key }, column.title)),
        ),
        rows.map((row, index) =>
          createElement(
            'p',
            { key: index },
            columns.map((column) => createElement('i', { key: column.key }, column.render(row))),
          ),
        ),
      );
    },
  };
});
vi.mock('@di/ui/desktop.web', () => ({ RadioCardGroup: () => null }));
vi.mock('@di/ui/diagent.web', () => ({
  DiAgentMark: () => null,
  DiAgentReadingIllustration: () => null,
  DiAgentRelearnIllustration: () => null,
  DiAgentSignInIllustration: () => null,
}));
const fill = (key: string, values: unknown[]) =>
  key.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)]));
vi.mock('@/shared/lib', () => ({
  translateUi: (key: string, ...values: unknown[]) => fill(key, values),
  translateCount: (key: string, count: number) => fill(key, [count]),
  translateMessage: (message: { key: string }) => message.key,
  useUiLanguage: () => undefined,
}));
import { DiAgentPanel } from './diagent-panel';

const record = (name: string, standard: [string, string], max: [string, string]) => ({
  name,
  standardAdult: standard[0],
  standardChildren: standard[1],
  maxAdult: max[0],
  maxChildren: max[1],
});
const activity: PmsAgentActivity = {
  kind: 'LEARNED',
  version: 1,
  hash: 'a'.repeat(64),
  readings: [
    {
      section: 'ROOM_TYPES',
      proof: { kind: 'total', count: 2 },
      records: [record('Deluxe', ['2', '0'], ['3', '1']), record('Superior', ['2', '1'], ['3', '2'])],
    },
    {
      section: 'ROOMS',
      proof: { kind: 'total', count: 2 },
      records: [
        { name: '101', type: 'Deluxe' },
        { name: '102', type: 'Superior' },
      ],
    },
  ],
};
const state: PmsSyncState = {
  activity,
  origin: null,
  active: null,
  source: null,
  waiting: false,
  syncedAt: null,
  foreignCurrency: false,
  running: false,
};
const confirm = () => {
  tables.length = 0;
  const agent = { state, status: null, waiting: 1, error: null, busy: false, act: vi.fn(), candidate: vi.fn() };
  return renderToStaticMarkup(
    createElement(DiAgentPanel, {
      agent,
      abilities: { sync: true, onboard: true },
      nativePms: false,
      timeZone: 'Asia/Ho_Chi_Minh',
    }),
  );
};
/** The narrowest Chrome side panel (360px) leaves 230px for a table inside the card, less 24px of outer inset. */
const FITS_NARROWEST_PANEL = 206;

it('writes a room type capacity as two short lines, standard then maximum, in one column', () => {
  const markup = confirm();
  const capacity = tables.find((table) => table.label === 'Sức chứa tôi đọc được')!;
  expect(capacity.columns.map((column) => column.title)).toEqual(['Hạng phòng', 'Sức chứa']);
  expect(markup).toContain('Tiêu chuẩn: 2 người lớn, 0 trẻ em');
  expect(markup).toContain('Tối đa: 3 người lớn, 1 trẻ em');
  expect(markup).toContain('Tiêu chuẩn: 2 người lớn, 1 trẻ em');
  expect(markup).toContain('Tối đa: 3 người lớn, 2 trẻ em');
});

it('keeps both confirm tables within the narrowest side panel, so nothing scrolls sideways', () => {
  confirm();
  expect(tables.map((table) => table.columns.length)).toEqual([3, 2]);
  for (const table of tables) {
    expect(
      table.columns.reduce((sum, column) => sum + (column.width ?? 200), 0),
      table.label,
    ).toBeLessThanOrEqual(FITS_NARROWEST_PANEL);
    // A column minimum holds at any width and would bring the sideways scroll back.
    expect(
      table.columns.filter((column) => column.minWidth !== undefined),
      table.label,
    ).toEqual([]);
  }
});

it('shows the counts the PMS shows beside what was read for every list', () => {
  const markup = confirm();
  expect(markup).toContain('Hạng phòng');
  expect(markup).toContain('Phòng');
  expect(tables[0]!.rows).toHaveLength(2);
});
