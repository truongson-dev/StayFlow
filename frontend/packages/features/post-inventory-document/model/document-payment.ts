import { z } from 'zod';
import { addDays } from '@repo/shared/lib';
import {
  documentPayMethodSchema,
  type DocumentPayment,
  type DocumentPayMethod,
  type DocumentPaymentMode,
  type DocumentType,
} from '@repo/entities/inventory';

// Source: backend inventory `DocumentPayment` (Paid / Later) and `DocumentPaymentCommand`.
/** Days after the document date a receipt paid later falls due, until the desk picks another day. */
export const PAYMENT_TERM_DAYS = 7;

/** The payment as a request carries it: paid on the spot names its method, paid later may name its due date. */
export const documentPaymentInputSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('PAID'), method: documentPayMethodSchema }),
  z.strictObject({ mode: z.literal('LATER'), dueDate: z.iso.date().optional() }),
]);
export type DocumentPaymentInput = z.input<typeof documentPaymentInputSchema>;

/** Only a receipt with money is paid for; every other document, and a receipt worth 0, records no payment. */
export const owesMoney = (type: DocumentType, total: number) => type === 'IN' && total > 0;

/**
 * What the editor holds: the choice (none yet while blank), the method behind "Đã trả" and the due date behind "Trả
 * sau". Both stay while the other is chosen, so switching back loses nothing the desk typed.
 */
export interface DocumentPaymentDraft {
  mode: DocumentPaymentMode | '';
  method: DocumentPayMethod;
  dueDate: string | null;
}

export const noPaymentDraft: DocumentPaymentDraft = { mode: '', method: 'CASH', dueDate: null };

export function paymentDraftOf(payment: DocumentPayment | null): DocumentPaymentDraft {
  if (!payment) return noPaymentDraft;
  return { mode: payment.mode, method: payment.method ?? noPaymentDraft.method, dueDate: payment.dueDate };
}

/** Picks a way to pay. "Trả sau" starts at the usual term after the document date when no due date is held. */
export function choosePayment(
  draft: DocumentPaymentDraft,
  mode: DocumentPaymentMode,
  documentDate: string,
): DocumentPaymentDraft {
  return {
    ...draft,
    mode,
    dueDate: mode === 'LATER' ? (draft.dueDate ?? addDays(documentDate, PAYMENT_TERM_DAYS)) : draft.dueDate,
  };
}

/** The payment to send, or `null` for no payment: nothing is chosen yet, or the document owes no money. */
export function paymentInputOf(draft: DocumentPaymentDraft, owes: boolean): DocumentPaymentInput | null {
  if (!owes || !draft.mode) return null;
  return draft.mode === 'PAID'
    ? { mode: 'PAID', method: draft.method }
    : { mode: 'LATER', ...(draft.dueDate ? { dueDate: draft.dueDate } : {}) };
}
