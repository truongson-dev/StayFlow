import { describe, expect, it } from 'vitest';
import { managedReservationCardNotice, managedReservationCheckoutStageLabels } from './managed-reservation-copy';
import type { ManagedReservation } from '../model/managed-reservation.schema';

describe('managed stay card notice', () => {
  it.each([
    ['AWAITING_INSPECTION', 'Chờ kiểm phòng'],
    ['AWAITING_PAYMENT', 'Chờ thanh toán'],
    ['IN_PROGRESS', 'Đang trả phòng'],
  ] satisfies [NonNullable<ManagedReservation['checkoutStage']>, string][])(
    '%s replaces timing with %s',
    (checkoutStage, key) => {
      for (const timing of ['overdue', 'due-out', 'upcoming'] as const) {
        expect(managedReservationCardNotice({ checkoutStage }, timing)).toEqual({ label: { key }, tone: 'warning' });
      }
      expect(managedReservationCheckoutStageLabels[checkoutStage]).toEqual({ key });
    },
  );
  it.each([null, undefined])('preserves existing timing without checkout (%s)', (checkoutStage) => {
    expect(managedReservationCardNotice({ checkoutStage }, 'overdue')).toEqual({
      label: { key: 'Quá giờ trả phòng' },
      tone: 'danger',
    });
    expect(managedReservationCardNotice({ checkoutStage }, 'due-out')).toEqual({
      label: { key: 'Trả phòng hôm nay' },
      tone: 'warning',
    });
    expect(managedReservationCardNotice({ checkoutStage }, 'upcoming')).toBeNull();
  });
});
