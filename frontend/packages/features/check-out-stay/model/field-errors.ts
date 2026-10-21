import type { ZodError } from 'zod';
import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';

/** The booking checkout's fee step and last step fields, in visual order. */
export const bookingCheckoutFieldOrder = ['choice', 'lines', 'earlyConfirmed', 'lateChoice', 'keyReturned'] as const;
export type BookingCheckoutField = (typeof bookingCheckoutFieldOrder)[number];

const linesCopy = { key: 'Nhập đủ mô tả, số lượng và đơn giá hợp lệ cho từng khoản phí.' };

/** The fee step field that shows a refusal of the `charges` request at `path`. */
function chargesFieldAt(path: readonly PropertyKey[]): BookingCheckoutField | undefined {
  const [key] = path;
  if (key === 'lines') return 'lines';
  if (key === 'confirmEarlyDeparture') return 'earlyConfirmed';
  if (key === 'applyLateSurcharge') return 'lateChoice';
  return undefined;
}

/**
 * Why the fee step cannot record the charges. `error` is the refusal of `checkOutStayInputSchema` for the `charges`
 * request it would send; the rest is what that request cannot carry: the fee decision itself (`choice`), lines that
 * do not parse (`linesParsed`), an early departure not yet accepted and a late surcharge not yet chosen.
 */
export function bookingCheckoutChargesFieldErrors(input: {
  error: ZodError | null | undefined;
  choice: '' | 'none' | 'fee';
  linesParsed: boolean;
  earlyUnconfirmed: boolean;
  lateUndecided: boolean;
}): FieldErrors<BookingCheckoutField> {
  const errors = zodFieldErrors(
    input.error,
    bookingCheckoutFieldOrder,
    {
      choice: { key: 'Chọn có phí phát sinh hoặc không có phí.' },
      lines: linesCopy,
      earlyConfirmed: { key: 'Xác nhận đồng ý điều chỉnh tiền phòng để tiếp tục.' },
      lateChoice: { key: 'Chọn tính hoặc miễn phụ thu trả muộn.' },
      keyReturned: { key: 'Xác nhận đã nhận lại chìa khóa để hoàn tất.' },
    },
    chargesFieldAt,
  );
  if (!input.choice) errors.choice = { key: 'Chọn có phí phát sinh hoặc không có phí.' };
  else if (!input.linesParsed) errors.lines ??= linesCopy;
  if (input.earlyUnconfirmed) errors.earlyConfirmed ??= { key: 'Xác nhận đồng ý điều chỉnh tiền phòng để tiếp tục.' };
  if (input.lateUndecided) errors.lateChoice ??= { key: 'Chọn tính hoặc miễn phụ thu trả muộn.' };
  return errors;
}

/** Why the last step cannot finish: the key the guest returned is not confirmed. */
export function bookingCheckoutKeyFieldErrors(keyMissing: boolean): FieldErrors<BookingCheckoutField> {
  return keyMissing ? { keyReturned: { key: 'Xác nhận đã nhận lại chìa khóa để hoàn tất.' } } : {};
}
