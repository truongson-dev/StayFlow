import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import {
  actorLabel,
  canWrite,
  documentPostActionLabels,
  documentPostTitleLabels,
  documentStatusFilterLabels,
  documentStatusLabel,
  newIdempotencyKey,
  staffNameMap,
  withOwnerName,
} from './back-office';

const english: Record<string, string> = { 'Chủ khách sạn': 'Owner', 'Nhân viên': 'Staff' };
const translate = (key: string) => english[key] ?? key;

afterEach(() => vi.unstubAllGlobals());

it('creates distinct UUID payment keys when randomUUID is unavailable', () => {
  vi.stubGlobal('crypto', { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
  const keys = Array.from({ length: 128 }, () => newIdempotencyKey());
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

it('uses the browser UUID generator when available', () => {
  const randomUUID = vi.fn(() => '00000000-0000-4000-8000-000000000001');
  vi.stubGlobal('crypto', { randomUUID });
  expect(newIdempotencyKey()).toBe('00000000-0000-4000-8000-000000000001');
  expect(randomUUID).toHaveBeenCalledOnce();
});

it('names the recording actor by staff name, then by kind, and keeps unknown kinds', () => {
  const names = new Map([['s1', 'Lan']]);
  expect(actorLabel({ type: 'STAFF', id: 's1' }, names, translate)).toBe('Lan');
  expect(actorLabel({ type: 'STAFF', id: 's2' }, names, translate)).toBe('Staff');
  expect(actorLabel({ type: 'OWNER', id: 'o' }, names, translate)).toBe('Owner');
  expect(actorLabel({ type: 'OWNER', id: 'o' }, withOwnerName(names, { id: 'o', name: 'Tùng' }), translate)).toBe(
    'Tùng',
  );
  expect(actorLabel({ type: 'ROBOT', id: 'r' }, names, translate)).toBe('ROBOT');
  expect(actorLabel(null, names, translate)).toBe('—');
});

it('offers writes only in native PMS mode with the granted code', () => {
  const can = (code: string) => code === 'finance.cash_entry.create';
  expect(canWrite(true, can, 'finance.cash_entry.create')).toBe(true);
  expect(canWrite(false, can, 'finance.cash_entry.create')).toBe(false);
  expect(canWrite(true, can, 'finance.cash_entry.void')).toBe(false);
});

it('maps staff ids to names', () => {
  expect(staffNameMap([{ id: 's1', name: 'Lan' }]).get('s1')).toBe('Lan');
});

it('names what a stock document does to stock, by type', () => {
  expect(documentPostActionLabels).toEqual({
    IN: 'Nhập kho',
    OUT: 'Xuất kho',
    ADJUST: 'Cập nhật tồn',
    STOCKTAKE: 'Cập nhật tồn',
  });
  expect(documentPostTitleLabels.IN).toBe('Nhập kho phiếu {0}?');
  const status = (type: string) => ['DRAFT', 'POSTED', 'VOID'].map((value) => documentStatusLabel(type, value));
  expect(status('IN')).toEqual(['Chưa nhập kho', 'Đã nhập kho', 'Đã hủy']);
  expect(status('OUT')).toEqual(['Chưa xuất kho', 'Đã xuất kho', 'Đã hủy']);
  expect(status('ADJUST')).toEqual(['Chưa cập nhật tồn', 'Đã cập nhật tồn', 'Đã hủy']);
  expect(status('STOCKTAKE')).toEqual(['Chưa cập nhật tồn', 'Đã cập nhật tồn', 'Đã hủy']);
  expect(documentStatusLabel('IN', 'ARCHIVED')).toBe('ARCHIVED');
});

it('filters every document type by one step wording and never says "ghi sổ"', () => {
  expect(documentStatusFilterLabels).toEqual({ DRAFT: 'Chưa xử lý', POSTED: 'Đã xử lý', VOID: 'Đã hủy' });
  const everything = [
    ...Object.values(documentPostActionLabels),
    ...Object.values(documentPostTitleLabels),
    ...Object.values(documentStatusFilterLabels),
    ...['IN', 'OUT', 'ADJUST', 'STOCKTAKE'].flatMap((type) =>
      ['DRAFT', 'POSTED', 'VOID'].map((s) => documentStatusLabel(type, s)),
    ),
  ];
  expect(everything.filter((label) => /ghi sổ/i.test(label))).toEqual([]);
});

it('adds the Owner to the name map only when their name is known', () => {
  const names = new Map([['s1', 'Lan']]);
  expect(withOwnerName(names, null)).toBe(names);
  expect(withOwnerName(names, { id: 'o', name: '' })).toBe(names);
  expect([...withOwnerName(names, { id: 'o', name: 'Tùng' })]).toEqual([
    ['s1', 'Lan'],
    ['o', 'Tùng'],
  ]);
});
