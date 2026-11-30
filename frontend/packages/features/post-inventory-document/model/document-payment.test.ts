import { describe, expect, it } from 'vitest';
import {
  choosePayment,
  documentPaymentInputSchema,
  noPaymentDraft,
  owesMoney,
  paymentDraftOf,
  paymentInputOf,
} from './document-payment';

describe('document payment', () => {
  it('owes money only for a receipt with a total above 0', () => {
    expect([owesMoney('IN', 1), owesMoney('IN', 0), owesMoney('OUT', 500), owesMoney('ADJUST', 500)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('accepts a method for Đã trả and an optional due date for Trả sau, nothing else', () => {
    const accepts = (value: unknown) => documentPaymentInputSchema.safeParse(value).success;
    expect([
      accepts({ mode: 'PAID', method: 'CASH' }),
      accepts({ mode: 'PAID', method: 'BANK_TRANSFER' }),
      accepts({ mode: 'LATER' }),
      accepts({ mode: 'LATER', dueDate: '2026-11-09' }),
    ]).toEqual([true, true, true, true]);
    expect([
      accepts({ mode: 'PAID' }),
      accepts({ mode: 'PAID', method: 'CHEQUE' }),
      accepts({ mode: 'PAID', method: 'CASH', dueDate: '2026-11-09' }),
      accepts({ mode: 'LATER', method: 'CASH' }),
      accepts({ mode: 'LATER', dueDate: '09/11' }),
      accepts({ mode: 'NEVER' }),
      accepts({}),
    ]).toEqual([false, false, false, false, false, false, false]);
  });

  it('starts Trả sau a week after the document date and keeps a date the desk already holds', () => {
    const later = choosePayment(noPaymentDraft, 'LATER', '2026-11-02');
    expect(later).toEqual({ mode: 'LATER', method: 'CASH', dueDate: '2026-11-09' });
    expect(choosePayment({ ...later, dueDate: '2026-12-01' }, 'LATER', '2026-11-02').dueDate).toBe('2026-12-01');
    // Switching to Đã trả and back loses neither the method nor the due date.
    const paid = choosePayment({ ...later, method: 'EWALLET' }, 'PAID', '2026-11-02');
    expect(paid).toEqual({ mode: 'PAID', method: 'EWALLET', dueDate: '2026-11-09' });
    expect(choosePayment(paid, 'LATER', '2026-11-02')).toEqual({ ...paid, mode: 'LATER' });
  });

  it('sends the chosen payment only for a document that owes money', () => {
    const paid = { mode: 'PAID' as const, method: 'CARD' as const, dueDate: '2026-11-09' };
    const later = { ...paid, mode: 'LATER' as const };
    expect(paymentInputOf(paid, true)).toEqual({ mode: 'PAID', method: 'CARD' });
    expect(paymentInputOf(later, true)).toEqual({ mode: 'LATER', dueDate: '2026-11-09' });
    expect(paymentInputOf({ ...later, dueDate: null }, true)).toEqual({ mode: 'LATER' });
    expect(paymentInputOf(paid, false)).toBeNull();
    expect(paymentInputOf(noPaymentDraft, true)).toBeNull();
  });

  it('reads a stored payment back into the editor', () => {
    expect(paymentDraftOf(null)).toEqual(noPaymentDraft);
    expect(paymentDraftOf({ mode: 'PAID', method: 'CARD', dueDate: null })).toEqual({
      mode: 'PAID',
      method: 'CARD',
      dueDate: null,
    });
    expect(paymentDraftOf({ mode: 'LATER', method: null, dueDate: '2026-11-09' })).toEqual({
      mode: 'LATER',
      method: 'CASH',
      dueDate: '2026-11-09',
    });
  });
});
