import { describe, expect, it } from 'vitest';
import type { CashShift, CurrentCashShift } from '@repo/entities/cash-shift';
import {
  cashShiftPromptKey,
  closerBeyond,
  decideCashShiftPrompt,
  type CashShiftPromptFacts,
} from './cash-shift-prompt';

const shift = (overrides: Partial<CashShift> = {}): CashShift => ({
  id: 'shift-1',
  businessDate: '2026-11-02',
  sequence: 1,
  modeAtOpen: 'DAILY',
  status: 'OPEN',
  openingCash: 2_000_000,
  cashIn: 3_000_000,
  cashOut: 500_000,
  entryCount: 4,
  expectedCash: 4_500_000,
  countedCash: null,
  variance: null,
  countedDenominations: null,
  closeMethod: null,
  openNote: null,
  handoverNote: null,
  openedBy: { type: 'STAFF', id: 'me' },
  closedBy: null,
  openedAt: '2026-11-02T00:30:00Z',
  closedAt: null,
  overdue: false,
  ...overrides,
});
const current = (mode: CurrentCashShift['mode'], open: CashShift | null): CurrentCashShift => ({
  mode,
  businessDate: '2026-11-02',
  shift: open,
});
const facts = (overrides: Partial<CashShiftPromptFacts> = {}): CashShiftPromptFacts => ({
  current: current('DAILY', null),
  dailyDone: false,
  staffId: 'me',
  canOpen: true,
  canClose: true,
  endingSoon: false,
  closers: [],
  shiftEnd: '2026-11-02T10:00:00Z',
  ...overrides,
});
const closer = (staffId: string, expectedEndAt: string) => ({ staffId, expectedEndAt });

describe('decideCashShiftPrompt', () => {
  it('never asks when cash shifts are off', () => {
    expect(decideCashShiftPrompt(facts({ current: current('OFF', null) }))).toBeNull();
    expect(decideCashShiftPrompt(facts({ current: current('OFF', shift()), endingSoon: true }))).toBeNull();
  });

  describe('opening', () => {
    it('asks DAILY when the date has no shift yet, and only with the open permission', () => {
      expect(decideCashShiftPrompt(facts())).toEqual({ kind: 'open' });
      expect(decideCashShiftPrompt(facts({ canOpen: false }))).toBeNull();
    });

    it('waits for the day history and stays quiet once DAILY already had its shift', () => {
      expect(decideCashShiftPrompt(facts({ dailyDone: undefined }))).toBeNull();
      expect(decideCashShiftPrompt(facts({ dailyDone: true }))).toBeNull();
    });

    it('asks every person on duty in HANDOVER whenever no shift is open', () => {
      const handover = facts({ current: current('HANDOVER', null), dailyDone: true });
      expect(decideCashShiftPrompt(handover)).toEqual({ kind: 'open' });
      expect(decideCashShiftPrompt({ ...handover, staffId: 'colleague' })).toEqual({ kind: 'open' });
    });

    it('asks nothing of DAILY staff while the day shift is open and the work shift is far from its end', () => {
      expect(
        decideCashShiftPrompt(facts({ current: current('DAILY', shift({ openedBy: { type: 'STAFF', id: 'x' } })) })),
      ).toBeNull();
    });
  });

  describe('closing first', () => {
    it('sends everyone to close an overdue shift, whoever opened it', () => {
      const overdue = shift({ overdue: true, businessDate: '2026-11-01', openedBy: { type: 'STAFF', id: 'other' } });
      for (const mode of ['DAILY', 'HANDOVER'] as const)
        expect(decideCashShiftPrompt(facts({ current: current(mode, overdue) }))).toEqual({
          kind: 'close-first',
          shift: overdue,
          reason: 'overdue',
        });
    });

    it('names the person whose HANDOVER shift is still open, but not the one who opened it', () => {
      const theirs = shift({ modeAtOpen: 'HANDOVER', openedBy: { type: 'STAFF', id: 'previous' } });
      expect(decideCashShiftPrompt(facts({ current: current('HANDOVER', theirs) }))).toEqual({
        kind: 'close-first',
        shift: theirs,
        reason: 'other',
      });
      expect(
        decideCashShiftPrompt(
          facts({ current: current('HANDOVER', { ...theirs, openedBy: { type: 'STAFF', id: 'me' } }) }),
        ),
      ).toBeNull();
    });

    it("treats an Owner-opened HANDOVER shift as someone else's", () => {
      const owners = shift({ modeAtOpen: 'HANDOVER', openedBy: { type: 'OWNER', id: 'me' } });
      expect(decideCashShiftPrompt(facts({ current: current('HANDOVER', owners) }))?.kind).toBe('close-first');
    });

    it('asks nothing of a person with neither permission', () => {
      const overdue = shift({ overdue: true });
      expect(
        decideCashShiftPrompt(facts({ current: current('DAILY', overdue), canOpen: false, canClose: false })),
      ).toBeNull();
    });
  });

  describe('closing soon', () => {
    it('asks the HANDOVER opener within the lead of their work shift end', () => {
      const mine = shift({ modeAtOpen: 'HANDOVER' });
      const base = facts({ current: current('HANDOVER', mine) });
      expect(decideCashShiftPrompt(base)).toBeNull();
      expect(decideCashShiftPrompt({ ...base, endingSoon: true })).toEqual({
        kind: 'closing-soon',
        shift: mine,
        lastCloser: false,
      });
      expect(decideCashShiftPrompt({ ...base, endingSoon: true, canClose: false })).toBeNull();
    });

    it('asks the last DAILY closer only, and waits for the colleagues on duty to be read', () => {
      const day = shift();
      const base = facts({ current: current('DAILY', day), endingSoon: true });
      expect(decideCashShiftPrompt({ ...base, closers: undefined })).toBeNull();
      expect(decideCashShiftPrompt({ ...base, closers: [closer('me', '2026-11-02T10:00:00Z')] })).toEqual({
        kind: 'closing-soon',
        shift: day,
        lastCloser: true,
      });
      expect(
        decideCashShiftPrompt({
          ...base,
          closers: [closer('me', '2026-11-02T10:00:00Z'), closer('late', '2026-11-02T14:00:00Z')],
        }),
      ).toBeNull();
    });

    it('does not let a colleague who leaves earlier or at the same time keep the DAILY close from the last one', () => {
      const closers = [closer('early', '2026-11-02T09:00:00Z'), closer('same', '2026-11-02T10:00:00Z')];
      expect(closerBeyond(closers, 'me', '2026-11-02T10:00:00Z')).toBe(false);
      expect(closerBeyond([closer('me', '2026-11-02T18:00:00Z')], 'me', '2026-11-02T10:00:00Z')).toBe(false);
    });

    it('asks a DAILY closer even when a colleague opened the day shift', () => {
      const day = shift({ openedBy: { type: 'STAFF', id: 'someone' } });
      expect(
        decideCashShiftPrompt(
          facts({ current: current('DAILY', day), endingSoon: true, closers: [closer('me', '2026-11-02T10:00:00Z')] }),
        )?.kind,
      ).toBe('closing-soon');
    });
  });
});

describe('cashShiftPromptKey', () => {
  it('holds a dismissal for the same ask and releases it when the work shift end moves', () => {
    const ask = { kind: 'closing-soon', shift: shift(), lastCloser: true } as const;
    expect(cashShiftPromptKey(ask, '2026-11-02', '2026-11-02T10:00:00Z')).toBe(
      cashShiftPromptKey(ask, '2026-11-02', '2026-11-02T10:00:00Z'),
    );
    expect(cashShiftPromptKey(ask, '2026-11-02', '2026-11-02T10:00:00Z')).not.toBe(
      cashShiftPromptKey(ask, '2026-11-02', '2026-11-02T11:00:00Z'),
    );
  });

  it('keeps one key per open date and per shift to close', () => {
    expect(cashShiftPromptKey({ kind: 'open' }, '2026-11-02', null)).not.toBe(
      cashShiftPromptKey({ kind: 'open' }, '2026-11-03', null),
    );
    expect(cashShiftPromptKey({ kind: 'close-first', shift: shift(), reason: 'other' }, '2026-11-02', null)).toBe(
      'close-first:shift-1',
    );
  });
});
