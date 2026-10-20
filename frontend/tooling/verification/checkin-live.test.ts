import { expect, it } from 'vitest';
import { createHttpClient, unwrapApiResult } from '../../packages/shared/api';
import { createCheckinGroupMutationOptions } from '../../packages/features/declare-checkin-group';
import { updateDeclaredPersonMutationOptions } from '../../packages/features/update-declared-person';
import { createConfigureRoom } from '../../packages/features/configure-room';
import { createBookingMutationOptions } from '../../packages/features/create-booking';
import { checkInStayMutationOptions } from '../../packages/features/check-in-stay';
import { createGuestApi } from '../../packages/entities/guest';
import { identitySchema } from '../../packages/entities/session';
import { accommodationId, mutate, required, runtime } from './live-fixtures';
import { emptyPersonDraft } from '../../packages/entities/checkin-group';

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'declaration -> partial room assignment -> guest credential -> remaining group, through real FE contracts',
  async () => {
    const owner = runtime();
    const reception = runtime();
    const housekeeper = runtime();
    const publicClient = createHttpClient({ baseUrl: required('FE_HEADLESS_LIVE_URL') });
    const now = new Date();
    const checkout = new Date(now.getTime() + 2 * 86400000);
    const hotelDate = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
    const person = (fullName: string, documentNumber: string) => ({
      ...emptyPersonDraft(),
      fullName,
      documentNumber,
      dateOfBirth: '1990-01-02',
      gender: 'male' as const,
      address: '12 Tran Phu, Da Nang',
    });
    try {
      await owner.login('owner');
      const roomApi = createConfigureRoom(owner.dependencies());
      const roomInput = { floorId: 'dev-floor-a', roomTypeId: 'dev-room-type-a', roomStatusId: 'dev-room-status-a' };
      const first = await roomApi.create({ ...roomInput, code: 'CI-CHECKIN-A', name: null });
      const second = await roomApi.create({ ...roomInput, code: 'CI-CHECKIN-B', name: null });
      const created = await mutate(
        owner.queryClient,
        createCheckinGroupMutationOptions({ client: publicClient, accommodationId }),
        {
          checkInDate: hotelDate(now),
          checkOutDate: hotelDate(checkout),
          purpose: 'leisure',
          roomPreference: 'family',
          otaSource: 'not_online',
          representative: person('Nguyễn An', '001190123456'),
          members: [person('Trần Bình', '001190123457')],
          paymentMode: 'SHARED_STAY',
        },
      );
      expect(created.code).toMatch(/^[A-Z0-9]{6}$/);
      await reception.login('manager');
      const guests = createGuestApi(reception.client);
      const readGroup = async () => unwrapApiResult(await guests.checkinGroup(accommodationId, created.code)).group;
      const submitted = await readGroup();
      expect(submitted.status).toBe('SUBMITTED');
      expect(submitted.people).toHaveLength(2);
      expect(submitted.paymentMode).toBe('SHARED_STAY');
      const representative = submitted.people.find((item) => item.role === 'REPRESENTATIVE');
      const companion = submitted.people.find((item) => item.role === 'MEMBER');
      if (!representative || !companion) throw new Error('Expected both submitted roles');
      const correctedDraft = {
        ...person('Trần Minh Bình', '001190123459'),
        email: 'binh@example.test',
        relation: 'Bạn',
      };
      const updatePerson = (identityId: string, draft = correctedDraft) =>
        mutate(reception.queryClient, updateDeclaredPersonMutationOptions(reception.dependencies()), {
          identityId,
          draft,
        });
      await expect(
        updatePerson(companion.id, { ...correctedDraft, documentNumber: '001190123456' }),
      ).rejects.toMatchObject({ error: { status: 409 } });
      await expect(updatePerson(companion.id, { ...correctedDraft, dateOfBirth: '2990-01-01' })).rejects.toMatchObject({
        error: { status: 400 },
      });
      await housekeeper.login('housekeeper');
      await expect(
        mutate(housekeeper.queryClient, updateDeclaredPersonMutationOptions(housekeeper.dependencies()), {
          identityId: companion.id,
          draft: correctedDraft,
        }),
      ).rejects.toMatchObject({ error: { status: 403 } });
      await updatePerson(companion.id);
      expect((await readGroup()).people.find((item) => item.id === companion.id)?.person).toMatchObject({
        fullName: 'Trần Minh Bình',
        email: 'binh@example.test',
        relation: 'Bạn',
      });
      await expect(
        mutate(
          reception.queryClient,
          updateDeclaredPersonMutationOptions({ ...reception.dependencies(), accommodationId: 'dev-hotel-b' }),
          { identityId: companion.id, draft: correctedDraft },
        ),
      ).rejects.toBeDefined();
      const booking = await mutate(reception.queryClient, createBookingMutationOptions(reception.dependencies()), {
        checkIn: now.toISOString(),
        checkOut: checkout.toISOString(),
        status: 'CONFIRMED',
        booker: { fullName: 'Người Đặt Phòng Riêng', phone: '0900000051' },
        rooms: [first, second].map((room) => ({ roomId: room.id, roomTypeId: room.roomTypeId })),
        idempotencyKey: `checkin-create-${now.getTime()}`,
      });
      const [firstStay, secondStay] = booking.rooms;
      if (!firstStay || !secondStay) throw new Error('Expected two pending room reservations');
      const input = {
        bookingId: booking.id,
        bookingRoomId: firstStay.id,
        checkinGroupCode: created.code,
        people: [{ identityId: companion.id }],
        // The fixture runs at any hour: settle a B34 early check-in surcharge up front rather than answer its 409.
        applyEarlySurcharge: true,
      };
      const checked = await mutate(reception.queryClient, checkInStayMutationOptions(reception.dependencies()), input);
      const room = checked.booking.rooms.find((item) => item.id === input.bookingRoomId)!;
      expect(room.reservationId).toBe(input.bookingRoomId);
      expect(room.occupants).toEqual([
        expect.objectContaining({ id: companion.id, fullName: 'Trần Minh Bình', isPrimary: true }),
      ]);
      await expect(updatePerson(companion.id)).rejects.toMatchObject({ error: { status: 409 } });
      const partial = await readGroup();
      expect(partial.status).toBe('SUBMITTED');
      expect(partial.people.find((item) => item.id === representative.id)?.reservationId).toBeNull();
      expect(partial.people.find((item) => item.id === companion.id)?.reservationId).toBe(room.reservationId);
      const token = new URL(checked.guestCredential.guestUrl).hash.slice('#access_token='.length);
      expect(token === checked.guestCredential.accessToken, 'URL and response carry the same guest token').toBe(true);
      const guestClient = createHttpClient({
        baseUrl: required('FE_HEADLESS_LIVE_URL'),
        getHeaders: () => ({ Authorization: `Bearer ${token}` }),
      });
      expect(unwrapApiResult(await guestClient.request('/api/authentication/me', identitySchema))).toMatchObject({
        type: 'GUEST',
        id: room.reservationId,
        accommodationId,
      });
      expect(await guests.checkinGroup('dev-hotel-b', created.code)).toMatchObject({
        ok: false,
        error: { kind: 'http', status: 404 },
      });
      await expect(
        mutate(reception.queryClient, checkInStayMutationOptions(reception.dependencies()), {
          ...input,
          bookingRoomId: secondStay.id,
        }),
      ).rejects.toMatchObject({ error: { kind: 'http', status: 409 } });
      await mutate(reception.queryClient, checkInStayMutationOptions(reception.dependencies()), {
        ...input,
        bookingRoomId: secondStay.id,
        people: [{ identityId: representative.id }],
      });
      expect((await readGroup()).status).toBe('USED');
    } finally {
      await housekeeper.dispose();
      await reception.dispose();
      await owner.dispose();
    }
  },
  60_000,
);

it.runIf(Boolean(process.env.FE_HEADLESS_LIVE_URL))(
  'public PWA options use hotel types, enforce scope, and preserve the preference in the declaration',
  async () => {
    const owner = runtime();
    const publicClient = createHttpClient({ baseUrl: required('FE_HEADLESS_LIVE_URL') });
    try {
      await owner.login('owner');
      const { checkinOptionsSchema, checkinGroupSchema, checkinGroupPath } =
        await import('../../packages/entities/checkin-group');
      const root = checkinGroupPath(accommodationId);
      const options = unwrapApiResult(await publicClient.request(`${root}/options`, checkinOptionsSchema));
      expect(options.roomTypes.length).toBeGreaterThan(0);
      const selected = options.roomTypes.find((type) => type.id === 'dev-room-type-a');
      if (!selected) throw new Error('Missing seeded room type');
      const input = {
        checkInDate: options.today,
        checkOutDate: new Date(Date.parse(`${options.today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10),
        purpose: 'leisure' as const,
        preferredRoomTypeId: selected.id,
        otaSource: 'not_online' as const,
        representative: {
          ...emptyPersonDraft(),
          fullName: 'Khách Thử Loại Phòng',
          documentNumber: '079190776611',
          dateOfBirth: '1990-01-01',
          address: '12 Trần Phú, Đà Nẵng',
        },
      };
      const datedOptions = unwrapApiResult(
        await publicClient.request(`${root}/options`, checkinOptionsSchema, {
          query: { checkInDate: input.checkInDate, checkOutDate: input.checkOutDate },
        }),
      );
      expect(datedOptions.roomTypes.find((type) => type.id === selected.id)?.availableCount).toEqual(
        expect.any(Number),
      );
      expect(
        datedOptions.roomTypes.every(
          (type) => type.availableCount === null || (type.availableCount !== undefined && type.availableCount >= 0),
        ),
      ).toBe(true);
      expect(
        await publicClient.request(`${root}/options`, checkinOptionsSchema, {
          query: { checkInDate: input.checkInDate },
        }),
      ).toMatchObject({ ok: false, error: { status: 400 } });
      await expect(
        mutate(owner.queryClient, createCheckinGroupMutationOptions({ client: publicClient, accommodationId }), {
          ...input,
          preferredRoomTypeId: 'dev-room-type-b',
        }),
      ).rejects.toThrow();
      const created = await mutate(
        owner.queryClient,
        createCheckinGroupMutationOptions({ client: publicClient, accommodationId }),
        input,
      );
      const own = unwrapApiResult(
        await publicClient.request(`${root}/me`, checkinGroupSchema, {
          headers: { 'X-Group-Token': created.groupToken },
        }),
      );
      expect(own.preferredRoomTypeId).toBe(selected.id);
      expect(own.preferredRoomTypeName).toBe(selected.name);
      expect(own.roomPreference).toBeNull();
      const reception = unwrapApiResult(
        await createGuestApi(owner.client).checkinGroup(accommodationId, created.code),
      ).group;
      expect(reception.preferredRoomTypeId).toBe(selected.id);
      expect(reception.preferredRoomTypeName).toBe(selected.name);
      expect(typeof reception.roomPreference).toBe('string');
      const noPreference = await mutate(
        owner.queryClient,
        createCheckinGroupMutationOptions({ client: publicClient, accommodationId }),
        { ...input, preferredRoomTypeId: undefined },
      );
      const noPreferenceOwn = unwrapApiResult(
        await publicClient.request(`${root}/me`, checkinGroupSchema, {
          headers: { 'X-Group-Token': noPreference.groupToken },
        }),
      );
      expect(noPreferenceOwn.preferredRoomTypeId).toBeNull();
      expect(noPreferenceOwn.roomPreference).toBeNull();
      expect(
        await publicClient.request(`${checkinGroupPath('missing-hotel')}/options`, checkinOptionsSchema),
      ).toMatchObject({ ok: false });
    } finally {
      await owner.dispose();
    }
  },
  120000,
);
