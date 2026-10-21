import { appUpdateFixture } from './app-update-fixture.mjs';
import { answerClientReport } from './client-reports.mjs';
import { createProcessStepFixture } from './process-step-fixture.mjs';
import { staffAccessFixture, staffDutyFixture } from './staff-duty-fixture.mjs';
import { OPEN_TICKET_COUNT_PATH, openTicketCountFixture } from './support-ticket-count-fixture.mjs';

/** Synthetic HTTP only: the built Console is real; these records prove presentation and request composition, not accounting. */
export function nativeReservationConsoleFixture() {
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 172800000).toISOString();
  const earlier = new Date(Date.now() - 86400000).toISOString();
  const catalog = (id, code, name) => ({
    id,
    accommodationId: 'hotel',
    code,
    name,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  const identity = {
    type: 'STAFF',
    id: 'manager',
    accommodationId: 'hotel',
    email: 'manager@example.test',
    name: 'Fixture manager',
    accommodationName: null,
    roomCode: null,
    roleCodes: ['manager'],
    permissionCodes: [
      'property.accommodation.read',
      'property.room.read',
      'property.room_type.read',
      'property.floor.read',
      'property.room_status.read',
      'reservation.reservation.read',
      'reservation.reservation.update',
      'booking.stay.check_in',
      'booking.stay.check_out',
      'billing.folio.read',
      'billing.folio.adjust',
      'billing.payment.create',
      'billing.payment.refund',
      'billing.folio.transfer_receivable',
      'guest.identity.read',
    ],
  };
  const session = {
    status: 'AUTHENTICATED',
    accessToken: 'fixture-access',
    refreshToken: 'fixture-refresh',
    tokenType: 'Bearer',
    serverTime: now,
    expiresAt: later,
  };
  const hotel = {
    id: 'hotel',
    ownerId: 'owner',
    name: 'Fixture Hotel',
    code: 'HOTEL',
    type: 'hotel',
    address: null,
    hotline: null,
    email: null,
    status: 'active',
    deletedAt: null,
    timeZone: 'Asia/Ho_Chi_Minh',
    pmsProfileId: 'StayFlow',
    createdAt: now,
    updatedAt: now,
  };
  const floors = Array.from({ length: 10 }, (_, i) => ({
    ...catalog(`floor-${i + 1}`, `F${i + 1}`, `Tầng ${i + 1}`),
    sortOrder: i + 1,
  }));
  const roomTypes = [
    {
      ...catalog('type', 'DLX', 'Deluxe hướng phố'),
      standardAdult: 2,
      standardChildren: 0,
      maxAdult: 3,
      maxChildren: 1,
    },
  ];
  const statuses = [
    ['ready', 'READY', 'Sẵn sàng'],
    ['occupied', 'OCCUPIED', 'Đang có khách'],
    ['dirty', 'DIRTY', 'Cần dọn'],
    ['maintenance', 'MAINTENANCE', 'Bảo trì'],
  ].map(([id, code, name], sortOrder) => ({ ...catalog(id, code, name), description: null, sortOrder }));
  const rooms = Array.from({ length: 100 }, (_, index) => {
    const floor = Math.floor(index / 10) + 1;
    const code = String(floor * 100 + (index % 10) + 1);
    return {
      ...catalog(`room-${index + 1}`, code, null),
      floorId: `floor-${floor}`,
      roomTypeId: 'type',
      roomStatusId: index < 6 ? 'occupied' : index === 99 ? 'dirty' : 'ready',
    };
  });
  const stays = Array.from({ length: 6 }, (_, index) => ({
    id: `stay-${index + 1}`,
    bookingId: index < 4 ? 'group-booking' : null,
    code: `STAY${String(index + 1).padStart(4, '0')}`,
    status: 'IN_HOUSE',
    nativePms: true,
    timeZone: hotel.timeZone,
    roomId: rooms[index].id,
    roomCode: rooms[index].code,
    roomTypeId: 'type',
    roomTypeName: roomTypes[0].name,
    ratePlan: 'DAY',
    checkIn: earlier,
    checkOut: later,
    checkedOutAt: null,
    overdue: false,
    occupants: [
      {
        identityId: `person-${index + 1}`,
        guestId: null,
        ageGroup: 'ADULT',
        isPrimary: true,
        erased: false,
        fullName: `Khách trải nghiệm ${index + 1}`,
      },
    ],
    price: { baseAmount: 1000000, roomTotal: 1000000, nights: [] },
  }));
  const charge = (stay) => ({
    id: `charge-${stay.id}`,
    type: 'ROOM',
    description: `Tiền phòng ${stay.roomCode}`,
    quantity: 1,
    unitAmount: 1000000,
    amount: 1000000,
    vatPercent: 8,
    vatAmount: 80000,
    refType: 'RESERVATION',
    refId: stay.id,
    originReservationId: 'room-1',
    createdBy: { type: 'STAFF', id: identity.id },
    createdAt: now,
    updatedAt: now,
  });
  const originalReceipt = {
    id: 'original-group-receipt',
    folioId: 'group-folio',
    kind: 'PAYMENT',
    method: 'BANK_TRANSFER',
    amount: 2000000,
    reference: 'GROUP-DEPOSIT-ONCE',
    note: null,
    cashEntryId: 'group-cash-entry',
    cashShiftId: null,
    debtId: null,
    receivedBy: { type: 'STAFF', id: identity.id },
    paidAt: now,
  };
  const groupStays = stays.slice(0, 4);
  const group = {
    id: 'group-folio',
    bookingId: 'group-booking',
    status: 'OPEN',
    closedAt: null,
    subtotal: 4000000,
    vat: 320000,
    total: 4320000,
    paid: 2000000,
    balance: 2320000,
    charges: groupStays.map(charge),
    payments: [originalReceipt],
    transfers: [],
    createdAt: now,
    updatedAt: now,
  };
  const covers = (stay) => ({ reservationId: stay.id, kinds: ['STAY', 'SERVICE'] });
  const groupAccount = { mode: 'SHARED_ALL', folios: [{ folio: group, rooms: groupStays.map(covers) }] };
  const nativeAccount = (stay) => ({
    mode: 'SHARED_ALL',
    folios: [
      {
        folio: {
          ...group,
          id: `folio-${stay.id}`,
          bookingId: null,
          subtotal: 1000000,
          vat: 80000,
          total: 1080000,
          paid: 0,
          balance: 1080000,
          charges: [charge(stay)],
          payments: [],
        },
        rooms: [covers(stay)],
      },
    ],
  });
  const state = {
    identity,
    session,
    hotel,
    floors,
    roomTypes,
    statuses,
    rooms,
    stays,
    groupAccount,
    groupFolio: group,
    originalReceipt,
    now,
    later,
    requests: [],
    // What the app counted of its own failures: the kinds it sent to the client-error route, in order.
    reports: [],
    unexpected: [],
    errors: [],
    hidden: false,
    checkout: null,
    bookingCheckout: { bookingId: 'group-booking', bookingStatus: 'CHECKED_IN', checkout: null },
    preview: {
      reservationId: 'stay-1',
      state: 'NOT_STARTED',
      folioId: 'group-folio',
      balance: 0,
      inspectionTaskId: null,
      inspectionRequired: true,
      inspectionCompletedAt: null,
      reviewNote: null,
      reviewedAt: null,
      reviewVersion: 0,
      policyCode: null,
      policyParams: {},
      mustSettle: false,
    },
    // The checkout dialogs report their moments to the BPMN case endpoints; what they reported is read here.
    processSteps: createProcessStepFixture({ now }),
  };
  const visible = (stay) =>
    state.hidden
      ? { ...stay, price: null, occupants: stay.occupants.map((person) => ({ ...person, fullName: null })) }
      : stay;
  const list = (items, url) => {
    const size = Number(url.searchParams.get('size') ?? 100);
    const page = Number(url.searchParams.get('page') ?? 0);
    return {
      items: items.slice(page * size, (page + 1) * size),
      page,
      size,
      hasNext: (page + 1) * size < items.length,
    };
  };
  state.install = async (page) => {
    page.on('pageerror', (error) => state.errors.push(error.message));
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const method = request.method();
      if (await answerClientReport(route, state.reports)) return;
      const json = (value, status = 200) => route.fulfill({ json: value, status });
      state.requests.push({
        method,
        path,
        query: Object.fromEntries(url.searchParams),
        body: request.postData() ? request.postDataJSON() : null,
      });
      if (path.endsWith('/refresh')) return json(session);
      if (path.startsWith('/api/authentication/me/onboarding/')) return json({ seen: true });
      if (path === '/api/authentication/me') return json(identity);
      if (path === '/api/authorization/accommodations/hotel/me') return json(staffAccessFixture(identity));
      if (path === '/api/staff/accommodations/hotel/work-shifts/current')
        return json(staffDutyFixture(identity, now, later));
      if (path === '/api/property/accommodations/hotel') return json(hotel);
      const property = { rooms, 'room-types': roomTypes, 'room-statuses': statuses, floors };
      for (const [name, items] of Object.entries(property))
        if (path === `/api/property/accommodations/hotel/${name}`) return json(list(items, url));
      if (path === '/api/booking/accommodations/hotel/reservations/managed') {
        const offset = Number(url.searchParams.get('offset') ?? 0),
          limit = Number(url.searchParams.get('limit') ?? 100);
        const inHouse = url.searchParams.get('inHouse') !== 'false';
        const rows = stays.filter((stay) => (stay.status === 'IN_HOUSE') === inHouse);
        return json({
          items: rows.slice(offset, offset + limit).map(visible),
          offset,
          limit,
          hasNext: offset + limit < rows.length,
          timeZone: hotel.timeZone,
          nativePms: true,
        });
      }
      const managedId = path.match(/^\/api\/booking\/accommodations\/hotel\/reservations\/([^/]+)\/management$/)?.[1];
      if (managedId) {
        const stay = stays.find((entry) => entry.id === managedId);
        if (stay) return json(visible(stay));
      }
      const folioStayId = path.match(/^\/api\/billing\/accommodations\/hotel\/reservations\/([^/]+)\/folio$/)?.[1];
      if (folioStayId) {
        const stay = stays.find((entry) => entry.id === folioStayId);
        if (stay) return json(stay.bookingId ? groupAccount : nativeAccount(stay));
      }
      if (path === '/api/billing/accommodations/hotel/bookings/group-booking/folios') return json(groupAccount);
      if (
        method === 'GET' &&
        /^\/api\/booking\/accommodations\/hotel\/reservations\/[^/]+\/(checkout|checkout-chat)$/.test(path)
      ) {
        if (path.endsWith('/checkout') && state.checkout) return json(state.checkout);
        return route.fulfill({ status: 204 });
      }
      if (path === OPEN_TICKET_COUNT_PATH) return json(openTicketCountFixture(url));
      const update = appUpdateFixture(path);
      if (update) return json(update);
      if (path.endsWith('/notifications/unread-count')) return json({ count: 0 });
      if (path === '/api/notification/accommodations/hotel/notifications') return json({ items: [], nextCursor: null });
      if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
      if (await state.handle?.({ route, request, url, path, method, json, visible })) return;
      if (await state.processSteps.answerRoute(route)) return;
      if (method === 'GET' && path === '/api/booking/accommodations/hotel/bookings/group-booking/checkout')
        return json(state.bookingCheckout);
      if (method === 'GET' && path.endsWith('/checkout/preview')) return json(state.preview);
      state.unexpected.push(`${method} ${path}`);
      return json({ code: 'FIXTURE_NOT_FOUND' }, 404);
    });
  };
  return state;
}

/** The in-house group booking of `stay-1`, as the booking read returns it. */
export function groupBookingDetail(fixture) {
  return {
    id: 'group-booking',
    accommodationId: 'hotel',
    code: 'BK26-TEST',
    status: 'CHECKED_IN',
    source: 'DIRECT',
    booker: { guestId: 'guest', fullName: 'Khách đặt phòng', erased: false },
    checkIn: fixture.now,
    checkOut: fixture.later,
    voucherCode: null,
    holdExpiresAt: null,
    note: null,
    cancelReason: null,
    confirmedAt: fixture.now,
    checkedInAt: fixture.now,
    checkedOutAt: null,
    cancelledAt: null,
    noShowAt: null,
    createdBy: { type: 'STAFF', id: 'manager' },
    version: 1,
    createdAt: fixture.now,
    updatedAt: fixture.now,
    roomsTotal: 0,
    folio: null,
    rooms: [
      {
        id: 'booking-room',
        roomTypeId: 'standard',
        roomId: fixture.stays[0].roomId,
        roomCode: '101',
        ratePlan: 'DAY',
        baseAmount: 0,
        roomTotal: 0,
        status: 'IN_HOUSE',
        reservationId: 'stay-1',
        checkedInAt: fixture.now,
        checkedOutAt: null,
        occupants: [],
      },
    ],
  };
}
