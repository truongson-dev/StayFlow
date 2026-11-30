import { adjustFolioMutationOptions } from '../../packages/features/adjust-folio';
import { settleDebtMutationOptions } from '../../packages/features/settle-debt';
import { folioQueryOptions } from '../../packages/entities/folio';
import { expect, it } from 'vitest';
import { createBookingMutationOptions } from '../../packages/features/create-booking';
import {
  previewBookingUpdateMutationOptions,
  updateBookingMutationOptions,
} from '../../packages/features/update-booking';
import { recordPaymentMutationOptions } from '../../packages/features/record-payment';
import { refundPaymentMutationOptions } from '../../packages/features/refund-payment';
import { createConfigureRoom } from '../../packages/features/configure-room';
import { bookingQueryOptions } from '../../packages/entities/booking';
import { apiErrorCode } from '../../packages/shared/api';
import { mutate, runtime } from './live-fixtures';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'paid booking upgrade and downgrade preserve payments through preview, save, collection and refund',
  async () => {
    const r = runtime();
    try {
      await r.login('owner');
      const d = r.dependencies();
      const suffix = String(Date.now()).slice(-8);
      const room = await createConfigureRoom(d).create({
        floorId: 'dev-floor-a',
        roomTypeId: 'dev-room-type-a',
        roomStatusId: 'dev-room-status-a',
        code: `EDIT-${suffix}`,
        name: null,
      });
      const start = new Date(Date.now() + 7 * 86400000);
      start.setUTCHours(7, 0, 0, 0);
      const end = new Date(start.getTime() + 86400000);
      end.setUTCHours(5, 0, 0, 0);
      const original = await mutate(r.queryClient, createBookingMutationOptions(d), {
        checkIn: start.toISOString(),
        checkOut: end.toISOString(),
        status: 'CONFIRMED',
        booker: { fullName: 'Booking edit live guest', phone: `09${suffix}` },
        rooms: [{ roomId: room.id, roomTypeId: room.roomTypeId, ratePlan: 'DAY' }],
        idempotencyKey: `edit-create-${suffix}`,
      });
      expect(original.folio).not.toBeNull();
      const originalTotal = original.folio!.total;
      await mutate(r.queryClient, recordPaymentMutationOptions(d), {
        bookingId: original.id,
        idempotencyKey: `edit-deposit-${suffix}`,
        amount: originalTotal,
        method: 'BANK_TRANSFER',
      });
      const read = () =>
        r.queryClient.fetchQuery({
          ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, original.id),
          staleTime: 0,
        });
      let current = await read();
      const unchanged = await mutate(r.queryClient, previewBookingUpdateMutationOptions(d), {
        bookingId: current.id,
        version: current.version,
        note: 'Keep the room assignment',
      });
      current = await mutate(r.queryClient, updateBookingMutationOptions(d), {
        bookingId: current.id,
        version: current.version,
        note: 'Keep the room assignment',
        confirmationToken: unchanged.confirmationToken,
      });
      expect(current.rooms[0]?.roomId).toBe(room.id);
      expect(current.folio?.total).toBe(originalTotal);
      for (const roomTypeId of ['dev-room-type-a-suite', 'dev-room-type-a-single']) {
        const draft = {
          bookingId: current.id,
          version: current.version,
          rooms: [{ bookingRoomId: current.rooms[0]!.id, roomTypeId, ratePlan: 'DAY' as const }],
        };
        const preview = await mutate(r.queryClient, previewBookingUpdateMutationOptions(d), draft);
        expect(preview.currentTotal).toBe(current.folio?.total);
        expect(preview.paid).toBe(current.folio?.paid);
        const oldVersion = current.version;
        const before = await read();
        expect(before.version).toBe(oldVersion);
        expect(before.rooms[0]?.roomTypeId).toBe(current.rooms[0]?.roomTypeId);
        current = await mutate(r.queryClient, updateBookingMutationOptions(d), {
          ...draft,
          confirmationToken: preview.confirmationToken,
        });
        expect(current.rooms[0]?.id).toBe(original.rooms[0]?.id);
        expect(current.rooms[0]?.roomTypeId).toBe(roomTypeId);
        expect(current.folio?.total).toBe(preview.proposedTotal);
        expect(current.folio?.paid).toBe(preview.paid);
        expect(current.folio?.balance).toBe(preview.balance);
        if (roomTypeId.endsWith('suite')) {
          expect(preview.balance).toBeGreaterThan(0);
          const staleDraft = { bookingId: current.id, version: current.version, note: 'Review before payment' };
          const stale = await mutate(r.queryClient, previewBookingUpdateMutationOptions(d), staleDraft);
          await mutate(r.queryClient, recordPaymentMutationOptions(d), {
            bookingId: current.id,
            idempotencyKey: `edit-topup-${suffix}`,
            amount: preview.balance,
            method: 'BANK_TRANSFER',
          });
          try {
            await mutate(r.queryClient, updateBookingMutationOptions(d), {
              ...staleDraft,
              confirmationToken: stale.confirmationToken,
            });
            throw new Error('Stale financial confirmation was accepted');
          } catch (error) {
            expect(apiErrorCode(error)).toBe('BOOKING_PRICE_CHANGED');
          }
        } else {
          expect(preview.balance).toBeLessThan(0);
          await mutate(r.queryClient, refundPaymentMutationOptions(d), {
            bookingId: current.id,
            idempotencyKey: `edit-refund-${suffix}`,
            amount: -preview.balance,
            method: 'BANK_TRANSFER',
            reason: 'Guest changed to a lower room category',
          });
        }
        current = await read();
        expect(current.folio?.balance).toBe(0);
      }
    } finally {
      await r.dispose();
    }
  },
  120000,
);

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'collected OTA receivable refunds require an explicit source, enforce its cash cap and replay once',
  async () => {
    const r = runtime();
    try {
      await r.login('owner');
      const d = r.dependencies();
      const suffix = String(Date.now()).slice(-8);
      const room = await createConfigureRoom(d).create({
        floorId: 'dev-floor-a',
        roomTypeId: 'dev-room-type-a',
        roomStatusId: 'dev-room-status-a',
        code: `AR-${suffix}`,
        name: null,
      });
      const start = new Date(Date.now() + 9 * 86400000);
      start.setUTCHours(7, 0, 0, 0);
      const end = new Date(start.getTime() + 86400000);
      end.setUTCHours(5, 0, 0, 0);
      const booking = await mutate(r.queryClient, createBookingMutationOptions(d), {
        checkIn: start.toISOString(),
        checkOut: end.toISOString(),
        status: 'CONFIRMED',
        source: 'AGODA',
        booker: { fullName: 'Collected OTA refund live', phone: `08${suffix}` },
        rooms: [{ roomId: room.id, roomTypeId: room.roomTypeId, ratePlan: 'DAY' }],
        idempotencyKey: `ar-create-${suffix}`,
      });
      const total = booking.folio!.total;
      expect(total).toBeGreaterThan(4);
      const paid = await mutate(r.queryClient, recordPaymentMutationOptions(d), {
        bookingId: booking.id,
        idempotencyKey: `ar-pay-${suffix}`,
        amount: total,
        method: 'OTA_COLLECT',
      });
      const sourcePaymentId = paid.payment.id;
      const initialFolio = await r.queryClient.fetchQuery({
        ...folioQueryOptions(d.client, d.sessionScope, d.accommodationId, booking.id),
        staleTime: 0,
      });
      const roomBase = initialFolio.charges
        .filter((charge) => charge.type === 'ROOM')
        .reduce((sum, charge) => sum + charge.amount, 0);
      expect(roomBase).toBeGreaterThan(4);
      const collected = Math.floor(roomBase / 2);
      await mutate(r.queryClient, settleDebtMutationOptions(d), {
        id: paid.payment.debtId!,
        idempotencyKey: `ar-collect-${suffix}`,
        amount: collected,
        method: 'BANK_TRANSFER',
      });
      await mutate(r.queryClient, adjustFolioMutationOptions(d), {
        bookingId: booking.id,
        idempotencyKey: `ar-adjust-${suffix}`,
        amount: -roomBase,
        reason: 'Audit room base price correction',
      });
      const read = () =>
        r.queryClient.fetchQuery({
          ...folioQueryOptions(d.client, d.sessionScope, d.accommodationId, booking.id),
          staleTime: 0,
        });
      const before = await read();
      expect(-before.balance).toBeGreaterThan(collected);
      expect(
        before.settledReceivableRefundSources?.find((source) => source.sourcePaymentId === sourcePaymentId)
          ?.settledRefundable,
      ).toBe(collected);
      const input = {
        bookingId: booking.id,
        idempotencyKey: `ar-refund-${suffix}`,
        sourcePaymentId,
        amount: collected,
        method: 'BANK_TRANSFER' as const,
        reason: 'Return collected OTA money',
      };
      try {
        await mutate(r.queryClient, refundPaymentMutationOptions(d), {
          ...input,
          idempotencyKey: `ar-over-${suffix}`,
          amount: collected + 1,
        });
        throw new Error('Refund exceeded the selected collected source');
      } catch (error) {
        expect(apiErrorCode(error)).toBe('BILLING_REFUND_EXCEEDS_OVERPAYMENT');
      }
      try {
        await mutate(r.queryClient, refundPaymentMutationOptions(d), {
          bookingId: booking.id,
          idempotencyKey: `ar-no-source-${suffix}`,
          amount: 1,
          method: 'BANK_TRANSFER',
          reason: 'Missing source must not consume receivable money',
        });
        throw new Error('An ordinary refund consumed collected receivable money');
      } catch (error) {
        expect(apiErrorCode(error)).toBe('BILLING_REFUND_EXCEEDS_OVERPAYMENT');
      }
      const first = await mutate(r.queryClient, refundPaymentMutationOptions(d), input);
      const replay = await mutate(r.queryClient, refundPaymentMutationOptions(d), input);
      expect(replay.payment.id).toBe(first.payment.id);
      expect(first.payment.sourcePaymentId).toBe(sourcePaymentId);
      const after = await read();
      expect(after.balance).toBe(before.balance + collected);
      expect(after.payments.filter((payment) => payment.kind === 'REFUND')).toHaveLength(1);
      expect(
        after.settledReceivableRefundSources?.find((source) => source.sourcePaymentId === sourcePaymentId)
          ?.settledRefundable ?? 0,
      ).toBe(0);
    } finally {
      await r.dispose();
    }
  },
  120000,
);
