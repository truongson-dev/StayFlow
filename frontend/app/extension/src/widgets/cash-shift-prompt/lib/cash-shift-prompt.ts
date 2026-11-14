import type { CashShift, CashShiftCloser, CurrentCashShift } from '@repo/entities/cash-shift';

/** What the prompt asks of the person on duty. */
export type CashShiftAsk =
  /** No cash shift is open: count the drawer and open one. */
  | { kind: 'open' }
  /**
   * A shift is still open that this person did not open (HANDOVER) or that outlived its day (any mode): it has to be
   * closed before another opens.
   */
  | { kind: 'close-first'; shift: CashShift; reason: 'overdue' | 'other' }
  /**
   * The person's work shift is about to end. `lastCloser` is a DAILY prompt: nobody with the close permission is on
   * duty beyond this person, so the day's shift closes now unless a colleague is about to come in.
   */
  | { kind: 'closing-soon'; shift: CashShift; lastCloser: boolean };

export interface CashShiftPromptFacts {
  current: CurrentCashShift;
  /** DAILY without an open shift: whether the business date already had its one shift (opened and closed). */
  dailyDone: boolean | undefined;
  staffId: string;
  canOpen: boolean;
  canClose: boolean;
  /** The person's running work shift is within the shared lead of its end. */
  endingSoon: boolean;
  /** Who else is on duty with the close permission; `undefined` until it is read. */
  closers: readonly CashShiftCloser[] | undefined;
  /** End of the person's own running work shift. */
  shiftEnd: string | null;
}

const openedBy = (shift: CashShift, staffId: string) =>
  shift.openedBy.type === 'STAFF' && shift.openedBy.id === staffId;

/** Whether a colleague other than [staffId] holds the close permission on duty until after [shiftEnd]. */
export const closerBeyond = (closers: readonly CashShiftCloser[], staffId: string, shiftEnd: string) =>
  closers.some((closer) => closer.staffId !== staffId && Date.parse(closer.expectedEndAt) > Date.parse(shiftEnd));

/**
 * The one prompt the current cash state asks of a person on duty, or null. It reads state only (never a click), so
 * it is the same on every Extension open until the state changes. It never guesses: facts still being read (the day's
 * history, the colleagues on duty) show nothing yet.
 */
export function decideCashShiftPrompt(facts: CashShiftPromptFacts): CashShiftAsk | null {
  const { current, staffId } = facts;
  if (current.mode === 'OFF') return null;
  const shift = current.shift?.status === 'OPEN' ? current.shift : null;
  if (!shift) {
    if (!facts.canOpen) return null;
    // DAILY keeps one shift per business date; once it was closed another cannot open that day.
    if (current.mode === 'DAILY' && facts.dailyDone !== false) return null;
    return { kind: 'open' };
  }
  if (!facts.canOpen && !facts.canClose) return null;
  if (shift.overdue) return { kind: 'close-first', shift, reason: 'overdue' };
  if (current.mode === 'HANDOVER' && !openedBy(shift, staffId)) return { kind: 'close-first', shift, reason: 'other' };
  if (!facts.canClose || !facts.endingSoon || !facts.shiftEnd) return null;
  if (current.mode === 'HANDOVER') return { kind: 'closing-soon', shift, lastCloser: false };
  if (!facts.closers || closerBeyond(facts.closers, staffId, facts.shiftEnd)) return null;
  return { kind: 'closing-soon', shift, lastCloser: true };
}

/** Identifies one ask, so "Để sau" holds for this Extension open and a new situation (or a moved end) asks again. */
export function cashShiftPromptKey(prompt: CashShiftAsk, businessDate: string, shiftEnd: string | null) {
  switch (prompt.kind) {
    case 'open':
      return `open:${businessDate}`;
    case 'close-first':
      return `close-first:${prompt.shift.id}`;
    case 'closing-soon':
      return `closing-soon:${prompt.shift.id}:${shiftEnd ?? ''}`;
  }
}
