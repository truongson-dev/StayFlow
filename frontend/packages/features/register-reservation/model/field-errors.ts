import type { FieldErrors } from '@repo/shared/lib';
import { z } from 'zod';

/** New stay fields in visual order: the room list, then the end date and time. */
export const registerReservationFieldOrder = ['roomId', 'expiresAt'] as const;
export type RegisterReservationField = (typeof registerReservationFieldOrder)[number];

const instant = z.iso.datetime({ offset: true });

/**
 * Problems of a new stay: a chosen room, and an end instant (`null` while the typed date or time is incomplete)
 * that lies after `now`.
 */
export function registerReservationFieldErrors(input: {
  roomId: string;
  expiresAt: string | null;
  now: number;
}): FieldErrors<RegisterReservationField> {
  const errors: FieldErrors<RegisterReservationField> = {};
  if (!input.roomId.trim()) errors.roomId = { key: 'Chọn phòng cho lưu trú.' };
  const end = reservationExpiryFieldErrors(input.expiresAt, input.now).expiresAt;
  if (end) errors.expiresAt = end;
  return errors;
}

/** The end of a stay: a complete date and time (DD/MM/YYYY, HH:mm) in the future. */
export function reservationExpiryFieldErrors(expiresAt: string | null, now: number): FieldErrors<'expiresAt'> {
  if (expiresAt === null || !instant.safeParse(expiresAt).success)
    return { expiresAt: { key: 'Nhập ngày (DD/MM/YYYY) và giờ (HH:mm) kết thúc hợp lệ.' } };
  if (Date.parse(expiresAt) <= now) return { expiresAt: { key: 'Thời điểm kết thúc phải sau thời điểm hiện tại.' } };
  return {};
}

/** Looking a stay up needs its code. */
export function reservationLookupFieldErrors(code: string): FieldErrors<'code'> {
  return code.trim() ? {} : { code: { key: 'Nhập mã lưu trú để tra cứu.' } };
}
