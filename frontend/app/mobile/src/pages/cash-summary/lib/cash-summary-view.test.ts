import { expect, it } from 'vitest';
import { debtSchema, type Debt } from '@repo/entities/debt';
import { debtSections, openDebts } from './cash-summary-view';

const debt = (id: string, patch: Partial<Debt>): Debt =>
  debtSchema.parse({
    id,
    code: id.toUpperCase(),
    kind: 'AR',
    supplierId: null,
    bookingId: null,
    sourceType: null,
    sourceId: null,
    partyName: 'Công ty Biển Xanh',
    contactName: null,
    contactPhone: null,
    contactEmail: null,
    total: 500000,
    settled: 0,
    remaining: 500000,
    dueDate: null,
    status: 'OPEN',
    agingBucket: 'current',
    note: null,
    version: 0,
    createdAt: '2026-09-20T02:00:00Z',
    updatedAt: '2026-09-20T02:00:00Z',
    ...patch,
  });

it('keeps only debts still owed, the earliest due first and undated last', () => {
  const debts = [
    debt('d1', { dueDate: null }),
    debt('d2', { dueDate: '2026-10-01', status: 'PARTIAL', settled: 100000, remaining: 400000 }),
    debt('d3', { dueDate: '2026-09-25' }),
    debt('d4', { status: 'SETTLED', settled: 500000, remaining: 0 }),
    debt('d5', { status: 'VOID' }),
  ];
  expect(openDebts(debts).map((entry) => entry.id)).toEqual(['d3', 'd2', 'd1']);
});

it('splits open debts into receivables then payables, each with its own total (R7-android-07)', () => {
  const debts = [
    debt('ap1', { kind: 'AP', dueDate: '2026-10-01', remaining: 300000 }),
    debt('ar1', { dueDate: '2026-09-30', remaining: 1350000 }),
    debt('ar2', { dueDate: '2026-06-23', remaining: 4120000 }),
    debt('ar3', { status: 'SETTLED', settled: 500000, remaining: 0 }),
  ];
  expect(
    debtSections(debts).map((section) => [section.kind, section.debts.map((entry) => entry.id), section.total]),
  ).toEqual([
    ['AR', ['ar2', 'ar1'], 5470000],
    ['AP', ['ap1'], 300000],
  ]);
  expect(debtSections([]).map((section) => [section.kind, section.debts.length, section.total])).toEqual([
    ['AR', 0, 0],
    ['AP', 0, 0],
  ]);
});
