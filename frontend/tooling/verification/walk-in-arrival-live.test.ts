import { expect, it } from 'vitest';
import { createHttpClient, unwrapApiResult } from '../../packages/shared/api';
import { createCheckinGroupMutationOptions } from '../../packages/features/declare-checkin-group';
import { createConfigureRoom } from '../../packages/features/configure-room';
import { receiveWalkInMutationOptions } from '../../packages/features/create-walk-in';
import { createBookingApi } from '../../packages/entities/booking';
import { createGuestApi } from '../../packages/entities/guest';
import { accommodationId, mutate, required, runtime } from './live-fixtures';
import { emptyPersonDraft } from '../../packages/entities/checkin-group';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'two desks race for one room: one complete arrival, no orphan booking or empty-room holds',
  async () => {
    const a = runtime();
    const b = runtime();
    const publicClient = createHttpClient({ baseUrl: required('FE_HEADLESS_LIVE_URL') });
    try {
      await a.login('owner');
      await b.login('manager');
      const now = new Date();
      const checkout = new Date(now.getTime() + 2 * 86400000);
      const day = (value: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(value);
      const roomApi = createConfigureRoom(a.dependencies());
      const setup = { floorId: 'dev-floor-a', roomTypeId: 'dev-room-type-a', roomStatusId: 'dev-room-status-a' };
      const first = await roomApi.create({ ...setup, code: 'RACE-A', name: null });
      const unused = await roomApi.create({ ...setup, code: 'RACE-FREE', name: null });
      const makeGroup = async (name: string, documentNumber: string) => {
        const created = await mutate(
          a.queryClient,
          createCheckinGroupMutationOptions({ client: publicClient, accommodationId }),
          {
            checkInDate: day(now),
            checkOutDate: day(checkout),
            purpose: 'tour_group',
            roomPreference: 'standard',
            otaSource: 'not_online',
            representative: {
              ...emptyPersonDraft(),
              fullName: name,
              documentNumber,
              dateOfBirth: '1990-01-01',
              address: '12 Tran Phu, Da Nang',
            },
          },
        );
        return unwrapApiResult(await createGuestApi(a.client).checkinGroup(accommodationId, created.code)).group;
      };
      const groupA = await makeGroup('Đoàn Kiểm Thử Một', '079190880101');
      const groupB = await makeGroup('Đoàn Kiểm Thử Hai', '079190880102');
      const input = (group: typeof groupA) => ({
        checkOut: checkout.toISOString(),
        checkinGroupCode: group.code,
        booker: { fullName: group.people[0]!.person!.fullName, phone: '0900000042' },
        rooms: [{ roomId: first.id, people: [{ identityId: group.people[0]!.id }] }],
        // The fixture runs at any hour: settle a B34 early check-in surcharge up front rather than answer its 409.
        applyEarlySurcharge: true,
      });
      const api = createBookingApi(a.client);
      const before = unwrapApiResult(await api.list(accommodationId, { q: 'Đoàn Kiểm Thử', size: 100 })).items.length;
      // Every selected room with zero people must be rejected, even if a client bypasses the UI.
      const invalid = await a.client.requestVoid(
        `/api/booking/accommodations/${accommodationId}/bookings/walk-in/check-in`,
        {
          method: 'POST',
          json: { ...input(groupA), rooms: [{ roomId: unused.id, people: [] }] },
        },
      );
      expect(invalid).toMatchObject({ ok: false, error: { status: 400 } });
      const outcomes = await Promise.allSettled([
        mutate(a.queryClient, receiveWalkInMutationOptions(a.dependencies()), input(groupA)),
        mutate(b.queryClient, receiveWalkInMutationOptions(b.dependencies()), input(groupB)),
      ]);
      const succeeded = outcomes.filter((result) => result.status === 'fulfilled');
      expect(succeeded).toHaveLength(1);
      const booking = succeeded[0]!.value;
      expect(booking.rooms).toHaveLength(1);
      expect(booking.rooms[0]).toMatchObject({ roomId: first.id, status: 'IN_HOUSE' });
      expect(booking.rooms[0]!.reservationId).toBeTruthy();
      const byCode = unwrapApiResult(
        await api.list(accommodationId, { q: booking.code, from: day(now), to: day(checkout) }),
      );
      expect(byCode.items.map((item) => item.id)).toContain(booking.id);
      const byPhone = unwrapApiResult(
        await api.list(accommodationId, { q: '0900000042', from: day(now), to: day(checkout) }),
      );
      expect(byPhone.items.map((item) => item.id)).toContain(booking.id);
      const outside = unwrapApiResult(
        await api.list(accommodationId, { q: booking.code, from: '2099-01-01', to: '2099-01-02' }),
      );
      expect(outside.items).toHaveLength(0);
      const after = unwrapApiResult(await api.list(accommodationId, { q: 'Đoàn Kiểm Thử', size: 100 }));
      expect(after.items.length).toBe(before + 1);
      const availability = unwrapApiResult(
        await api.availability(accommodationId, {
          checkIn: new Date().toISOString(),
          checkOut: checkout.toISOString(),
        }),
      );
      expect(availability.items.find((room) => room.roomId === unused.id)?.available).toBe(true);
      // A failure after booking creation must roll back the booking too (already-used identity).
      const winnerGroup = outcomes[0]!.status === 'fulfilled' ? groupA : groupB;
      await expect(
        mutate(a.queryClient, receiveWalkInMutationOptions(a.dependencies()), {
          ...input(winnerGroup),
          rooms: [{ roomId: unused.id, people: [{ identityId: winnerGroup.people[0]!.id }] }],
        }),
      ).rejects.toBeDefined();
      expect(unwrapApiResult(await api.list(accommodationId, { q: 'Đoàn Kiểm Thử', size: 100 })).items.length).toBe(
        before + 1,
      );
      expect(
        unwrapApiResult(
          await api.availability(accommodationId, {
            checkIn: new Date().toISOString(),
            checkOut: checkout.toISOString(),
          }),
        ).items.find((room) => room.roomId === unused.id)?.available,
      ).toBe(true);
    } finally {
      await a.dispose();
      await b.dispose();
    }
  },
  60_000,
);
