import { parseMoney, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { openCashShiftInputSchema } from './input';

/**
 * Opening a cashier shift: the float counted into the drawer. The optional note is not checked here: its input is
 * capped at the schema's 500 characters and a blank note is left out, so the schema cannot refuse it.
 */
export const openCashShiftFieldOrder = ['openingCash'] as const;
export type OpenCashShiftField = (typeof openCashShiftFieldOrder)[number];

/** Why `openCashShiftInputSchema` refuses the typed float (null while the text is not an amount), by field. */
export function openCashShiftFieldErrors(input: { openingCash: string }): FieldErrors<OpenCashShiftField> {
  return zodFieldErrors(
    openCashShiftInputSchema.pick({ openingCash: true }).safeParse({ openingCash: parseMoney(input.openingCash) })
      .error,
    openCashShiftFieldOrder,
    { openingCash: { key: 'Nhập số tiền đầu ca trong ngăn kéo.' } },
  );
}
