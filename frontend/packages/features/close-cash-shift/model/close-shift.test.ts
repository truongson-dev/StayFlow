import { describe, expect, it } from 'vitest';
import type { CashShift } from '@repo/entities/cash-shift';
import { closeShiftProblem, closeTally, countStarted, parseDenominations } from './close-shift';

const shift = {
  id: 's1',
  modeAtOpen: 'DAILY',
  expectedCash: 700000,
} as CashShift;

describe('close shift', () => {
  it('parses banknote counts and drops zeros', () => {
    expect(parseDenominations({ 500000: '1', 200000: ' 1 ', 1000: '0' })).toEqual({ 500000: 1, 200000: 1 });
    expect(parseDenominations({ 500000: '1.5' })).toBeNull();
  });

  it('counts the 500 and 200 notes that 8% VAT leaves in a bill (R5-08)', () => {
    expect(parseDenominations({ 1000: '3', 500: '1', 200: '2' })).toEqual({ 1000: 3, 500: 1, 200: 2 });
    expect(closeTally({ ...shift, expectedCash: 3900 }, 'MANUAL', { 1000: 3, 500: 1, 200: 2 })?.variance).toBe(0);
  });

  it('tells an untouched count from a count of zero', () => {
    expect(countStarted({})).toBe(false);
    expect(countStarted({ 500000: ' ' })).toBe(false);
    expect(countStarted({ 1000: '0' })).toBe(true);
    expect(closeShiftProblem(shift, 'MANUAL', {}, '', false)).toBe('uncounted');
    expect(closeShiftProblem(shift, 'QUICK_SYSTEM', null, '', false)).toBeNull();
  });

  it('settles a close on the counted cash, or on the expected cash when closing by the system figure', () => {
    expect(closeTally(shift, 'MANUAL', { 500000: 1 })).toEqual({
      expected: 700000,
      counted: 500000,
      variance: -200000,
    });
    expect(closeTally(shift, 'MANUAL', { 500000: 1, 200000: 1 })).toEqual({
      expected: 700000,
      counted: 700000,
      variance: 0,
    });
    expect(closeTally(shift, 'QUICK_SYSTEM', null)).toEqual({ expected: 700000, counted: 700000, variance: 0 });
    expect(closeTally(shift, 'MANUAL', null)).toBeNull();
  });

  it('needs a note for a variance and a counted close with a note for handover', () => {
    expect(closeShiftProblem(shift, 'MANUAL', { 500000: 1, 200000: 1 }, '', true)).toBeNull();
    expect(closeShiftProblem(shift, 'MANUAL', { 500000: 1 }, '', true)).toBe('note');
    expect(closeShiftProblem(shift, 'MANUAL', { 500000: 1 }, 'Thiếu tiền lẻ', true)).toBeNull();
    expect(closeShiftProblem(shift, 'MANUAL', null, '', true)).toBe('count');
    expect(closeShiftProblem(shift, 'QUICK_SYSTEM', null, '', true)).toBeNull();
    const handover = { ...shift, modeAtOpen: 'HANDOVER' } as CashShift;
    expect(closeShiftProblem(handover, 'QUICK_SYSTEM', null, 'x', true)).toBe('handover-method');
    expect(closeShiftProblem(handover, 'MANUAL', { 500000: 1, 200000: 1 }, '', true)).toBe('note');
  });
});

it('requires a real count and variance explanation when expected cash is negative', () => {
  const negative = { ...shift, expectedCash: -100000 };
  expect(closeShiftProblem(negative, 'QUICK_SYSTEM', null, '', false)).toBe('negative-cash');
  expect(closeTally(negative, 'QUICK_SYSTEM', null)).toBeNull();
  expect(closeShiftProblem(negative, 'MANUAL', {}, '', false)).toBe('uncounted');
  expect(closeShiftProblem(negative, 'MANUAL', {}, '', true)).toBe('note');
  expect(closeShiftProblem(negative, 'MANUAL', {}, 'No physical cash; investigate expense posting', true)).toBeNull();
  expect(closeTally(negative, 'MANUAL', {})).toEqual({ expected: -100000, counted: 0, variance: 100000 });
});
