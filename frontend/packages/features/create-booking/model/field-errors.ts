import type { ZodError } from 'zod';
import { ApiRequestError, apiErrorCode, apiErrorField, clockTime } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';

/** The booking form's fields, in visual order: the new-booking and the edit drawer share them. */
export const createBookingFieldOrder = [
  'name',
  'phone',
  'email',
  'stayingName',
  'stayingPhone',
  'stay',
  'checkIn',
  'checkOutDate',
  'checkOut',
  'source',
  'rooms',
  'voucher',
  'note',
] as const;
export type CreateBookingField = (typeof createBookingFieldOrder)[number];

/** The form field that shows a refusal of `createBookingInputSchema` or `updateBookingInputSchema` at `path`. */
function fieldAt(path: readonly PropertyKey[]): CreateBookingField | undefined {
  const [key, inner] = path;
  if (key === 'booker' || key === 'bookerGuestId')
    return inner === 'phone' ? 'phone' : inner === 'email' ? 'email' : 'name';
  if (key === 'stayingGuest' || key === 'stayingGuestId') return inner === 'phone' ? 'stayingPhone' : 'stayingName';
  if (key === 'voucherCode') return 'voucher';
  return createBookingFieldOrder.find((field) => field === key);
}

/**
 * Why `createBookingInputSchema` refuses the drawer's request, or `updateBookingInputSchema` the edit's (`error`), by
 * field: both name the booker, the staying guest, the stay and the voucher alike. A typed voucher must also be applied
 * (or removed) before the quote it prices can be submitted: that draft state never reaches the schema.
 */
export function createBookingFieldErrors(
  error: ZodError | null | undefined,
  voucherUnapplied: boolean,
): FieldErrors<CreateBookingField> {
  const errors = zodFieldErrors(
    error,
    createBookingFieldOrder,
    {
      name: textFieldCopy({ key: 'Nhập họ tên người đặt.' }),
      phone: textFieldCopy({ key: 'Nhập số điện thoại.' }),
      email: textFieldCopy({ key: 'Nhập email.' }),
      stayingName: textFieldCopy({ key: 'Nhập họ tên người lưu trú.' }),
      stayingPhone: textFieldCopy({ key: 'Nhập số điện thoại.' }),
      stay: { key: 'Chọn ngày và giờ nhận phòng.' },
      checkIn: { key: 'Chọn ngày và giờ nhận phòng.' },
      checkOutDate: { key: 'Chọn ngày và giờ trả phòng.' },
      checkOut: (issue) =>
        issue.code === 'custom' && issue.params?.reason === 'CHECK_OUT_MUST_BE_AFTER_CHECK_IN'
          ? { key: 'Giờ trả phòng phải sau giờ nhận phòng.' }
          : { key: issue.code === 'custom' ? 'Ngày hoặc giờ trả phòng không hợp lệ.' : 'Chọn ngày và giờ trả phòng.' },
      source: { key: 'Chọn nguồn đặt phòng.' },
      rooms: { key: 'Chọn hạng phòng cho từng phòng.' },
      voucher: textFieldCopy({ key: 'Nhập mã voucher.' }),
      note: textFieldCopy({ key: 'Nhập ghi chú.' }),
    },
    fieldAt,
  );
  if (voucherUnapplied)
    errors.voucher ??= { key: 'Bấm Áp dụng để kiểm tra mã hoặc Bỏ mã để tiếp tục không dùng voucher.' };
  return errors;
}

/** "Áp dụng" checks the typed voucher code against the current quote: there must be a code to check. */
export function applyVoucherFieldErrors(code: string): FieldErrors<'code'> {
  return code ? {} : { code: { key: 'Nhập mã voucher để áp dụng.' } };
}

/** The backend owns hotel business dates and overnight configuration; show its refusal on the stay it names. */
export function bookingStayProblem(error: unknown): { field: CreateBookingField; message: Message } | null {
  const params = error instanceof ApiRequestError && error.error.kind === 'http' ? error.error.params : undefined;
  const code = apiErrorCode(error);
  if (code === 'BOOKING_INVALID_INPUT' || code === 'PRICING_INVALID_INPUT') {
    const field = apiErrorField(error);
    if (field !== 'checkIn' && field !== 'checkOut') return null;
    const copy: Record<string, string> =
      field === 'checkIn'
        ? {
            CHECK_IN_REQUIRED: 'Chọn ngày và giờ nhận phòng.',
            INVALID_DATE_TIME_FORMAT: 'Vui lòng chọn lại ngày và giờ nhận phòng.',
          }
        : {
            CHECK_OUT_REQUIRED: 'Chọn ngày và giờ trả phòng.',
            INVALID_DATE_TIME_FORMAT: 'Vui lòng chọn lại ngày và giờ trả phòng.',
            CHECK_OUT_MUST_BE_AFTER_CHECK_IN: 'Ngày và giờ trả phòng phải sau ngày và giờ nhận phòng.',
            ...(code === 'BOOKING_INVALID_INPUT'
              ? {
                  DAY_RATE_REQUIRES_LATER_DATE:
                    'Gói theo ngày yêu cầu ngày trả phòng sau ngày nhận phòng. Hãy đổi ngày trả hoặc chọn gói theo giờ.',
                  IN_HOUSE_STAY_CAN_ONLY_EXTEND:
                    'Không thể rút ngắn ngày trả của khách đang lưu trú. Nếu khách rời sớm, hãy thực hiện quy trình Trả phòng.',
                  STAY_DURATION_LIMIT_EXCEEDED:
                    'Thời gian lưu trú vượt giới hạn cho phép. Vui lòng kiểm tra lại ngày trả phòng.',
                  CHECK_OUT_MUST_BE_IN_FUTURE: 'Ngày và giờ trả phòng phải sau thời điểm hiện tại.',
                }
              : {}),
          };
    return {
      field:
        field === 'checkIn'
          ? 'checkIn'
          : params?.reason === 'CHECK_OUT_MUST_BE_IN_FUTURE' && code === 'BOOKING_INVALID_INPUT'
            ? 'checkOut'
            : 'checkOutDate',
      message: {
        key:
          (typeof params?.reason === 'string' && Object.hasOwn(copy, params.reason) && copy[params.reason]) ||
          (field === 'checkIn' ? 'Ngày hoặc giờ nhận phòng không hợp lệ.' : 'Ngày hoặc giờ trả phòng không hợp lệ.'),
      },
    };
  }
  if (code !== 'PRICING_OVERNIGHT_OUT_OF_WINDOW') return null;
  const start = clockTime(params?.startTime),
    end = clockTime(params?.endTime);
  return {
    field: 'stay',
    message:
      start && end
        ? {
            key: 'Giá qua đêm chỉ áp dụng một đêm, nhận từ {0} và trả trước {1} hôm sau. Hãy chọn giá theo ngày.',
            values: [start, end],
          }
        : { key: 'Giá qua đêm chỉ áp dụng một đêm trong khung giờ qua đêm. Hãy chọn giá theo ngày.' },
  };
}
