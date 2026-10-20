import type { ChargeLineDraft } from '@repo/entities/booking';
import type { Folio } from '@repo/entities/folio';

/** Hydrate the explicitly edited stay's captured extras; omitted checkout extras still preserve the server lines. */
export function reservationCheckoutExtrasDraft(
  folio: Pick<Folio, 'charges'>,
  reservationId: string,
): ChargeLineDraft[] {
  const prefix = `${reservationId}:`;
  return folio.charges
    .filter(
      (charge) =>
        charge.type === 'EXTRA' &&
        charge.refType === 'ROOM_CHECKOUT_EXTRA' &&
        charge.refId?.startsWith(prefix) &&
        /^\d+$/.test(charge.refId.slice(prefix.length)),
    )
    .sort((a, b) => Number(a.refId?.slice(prefix.length)) - Number(b.refId?.slice(prefix.length)))
    .map((charge) => ({
      key: charge.id,
      description: charge.description,
      quantity: String(charge.quantity),
      unitAmount: String(charge.unitAmount),
      vat: charge.vatPercent === null ? 'NONE' : charge.vatPercent === 10 ? 'FULL_RATE' : 'HOTEL_RATE',
    }));
}
