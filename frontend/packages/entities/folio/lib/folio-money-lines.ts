import type { Folio, FolioCharge, Payment } from '../model/folio.schema';

/** One row of a folio's money: signed so that the rows add up to `total` and `paid` of the folio. */
export type FolioMoneyLine =
  | { kind: 'charge'; id: string; at: string; amount: number; charge: FolioCharge }
  | { kind: 'payment'; id: string; at: string; amount: number; payment: Payment }
  | { kind: 'transfer'; id: string; at: string; amount: number; otherFolioId: string };

/** What a charge adds to the total, VAT included. */
export const chargeGross = (charge: Pick<FolioCharge, 'amount' | 'vatAmount'>) => charge.amount + charge.vatAmount;

/**
 * Money moved per payment and other folio, netted so that a move and its undo leave no row. It stays out of
 * `payments`, and only `paid` counts it.
 */
function movedLines(folio: Pick<Folio, 'id' | 'transfers'>) {
  const moved = new Map<string, Extract<FolioMoneyLine, { kind: 'transfer' }>>();
  for (const transfer of folio.transfers) {
    const incoming = transfer.toFolioId === folio.id;
    const otherFolioId = incoming ? transfer.fromFolioId : transfer.toFolioId;
    const id = `${transfer.paymentId}:${otherFolioId}`;
    const amount = (moved.get(id)?.amount ?? 0) + (incoming ? transfer.amount : -transfer.amount);
    moved.set(id, { kind: 'transfer', id, at: transfer.createdAt, amount, otherFolioId });
  }
  return [...moved.values()].filter((line) => line.amount !== 0);
}

/**
 * Every charge, payment and moved amount of one folio, oldest first. A room line reads at `stayStart` of its room when
 * given: it is the money of those nights, whenever the booking posted it.
 */
export function folioMoneyLines(
  folio: Pick<Folio, 'id' | 'charges' | 'payments' | 'transfers'>,
  stayStart?: (reservationId: string) => string | undefined,
): FolioMoneyLine[] {
  const lines: FolioMoneyLine[] = [
    ...folio.charges.map((charge) => ({
      kind: 'charge' as const,
      id: charge.id,
      at: (charge.type === 'ROOM' ? stayStart?.(charge.originReservationId) : undefined) ?? charge.createdAt,
      amount: chargeGross(charge),
      charge,
    })),
    ...folio.payments.map((payment) => ({
      kind: 'payment' as const,
      id: payment.id,
      at: payment.paidAt,
      amount: payment.kind === 'PAYMENT' ? payment.amount : -payment.amount,
      payment,
    })),
    ...movedLines(folio),
  ];
  return lines.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
