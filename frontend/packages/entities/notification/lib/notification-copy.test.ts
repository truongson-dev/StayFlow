import { describe, expect, it } from 'vitest';
import { notificationSchema } from '../model/notification';
import { adminNotificationSchema } from '../model/admin-notification';
import { agencyNotificationSchema } from '../model/agency-notification';
import { describeAdminNotification, describeAgencyNotification, describeNotification } from './notification-copy';

const stored = { title: 'Stored title', body: 'Stored body' };

describe('notification copy', () => {
  it('parses items with and without params', () => {
    const item = {
      id: 'n',
      kind: 'TASK_ASSIGNED',
      requestId: 't',
      ...stored,
      createdAt: '2026-09-11T00:00:00Z',
      readAt: null,
      pushStatus: 'DONE',
    };
    expect(notificationSchema.parse(item).params).toBeUndefined();
    expect(notificationSchema.parse({ ...item, params: null }).params).toBeNull();
    expect(notificationSchema.parse({ ...item, params: { content: 'Thêm khăn', urgent: true } }).params).toEqual({
      content: 'Thêm khăn',
      urgent: true,
    });
    expect(notificationSchema.safeParse({ ...item, params: { nested: {} } }).success).toBe(false);
  });

  it('keeps the stored text for rows written before params existed', () => {
    expect(describeNotification({ kind: 'TASK_AVAILABLE', params: null, ...stored })).toEqual(stored);
    expect(describeNotification({ kind: 'CHANNEL_MESSAGE', params: undefined, ...stored })).toEqual(stored);
  });

  it('titles tasks by kind and shows the request content as written', () => {
    expect(describeNotification({ kind: 'TASK_ESCALATED', params: { content: 'Thêm khăn' }, ...stored })).toEqual({
      title: { key: 'Công việc cần phân công' },
      body: 'Thêm khăn',
    });
    expect(describeNotification({ kind: 'TASK_REMINDER', params: {}, ...stored })).toEqual({
      title: { key: 'Nhắc công việc' },
      body: 'Stored body',
    });
    expect(describeNotification({ kind: 'TASK_COMPLETED', params: { content: 'Dọn phòng' }, ...stored })).toEqual({
      title: { key: 'Công việc đã hoàn tất' },
      body: 'Dọn phòng',
    });
  });

  it("puts a guest's message on an unheld request before reception, after its room number", () => {
    const item = {
      kind: 'TASK_GUEST_MESSAGE' as const,
      params: { content: 'Cho thêm 2 chai nước', roomCode: '107' },
      ...stored,
    };
    expect(notificationSchema.shape.kind.safeParse('TASK_GUEST_MESSAGE').success).toBe(true);
    expect(describeNotification(item)).toEqual({
      title: { key: 'Khách nhắn về yêu cầu chưa có người nhận' },
      body: { key: 'P.{0} · {1}', values: ['107', 'Cho thêm 2 chai nước'] },
    });
  });

  it('leads a task with its room number so identical tasks of different rooms read apart', () => {
    const clean = (roomCode?: string) =>
      describeNotification({
        kind: 'TASK_AVAILABLE',
        params: { content: 'Dọn phòng sau khi khách trả phòng.', ...(roomCode === undefined ? {} : { roomCode }) },
        ...stored,
      }).body;
    expect(clean('107')).toEqual({ key: 'P.{0} · {1}', values: ['107', 'Dọn phòng sau khi khách trả phòng.'] });
    expect(clean('208')).not.toEqual(clean('107'));
    // A task without a room, a blank code and a row written before the room existed show the content alone.
    expect(clean()).toBe('Dọn phòng sau khi khách trả phòng.');
    expect(clean(' ')).toBe('Dọn phòng sau khi khách trả phòng.');
    expect(describeNotification({ kind: 'TASK_ASSIGNED', params: { roomCode: '305' }, ...stored }).body).toEqual({
      key: 'P.{0} · {1}',
      values: ['305', 'Stored body'],
    });
    expect(describeNotification({ kind: 'TASK_ASSIGNED', params: null, ...stored })).toEqual(stored);
  });

  it('names the sender and describes attachments', () => {
    const channel = (params: Record<string, string | number>) =>
      describeNotification({ kind: 'CHANNEL_MESSAGE', params, ...stored });
    expect(channel({ senderKind: 'STAFF', senderName: 'An', text: 'Xin chào' })).toEqual({
      title: 'An',
      body: 'Xin chào',
    });
    expect(channel({ senderKind: 'GUEST', attachmentCount: 3 })).toEqual({
      title: { key: 'Khách' },
      body: { key: 'Đã gửi {0} tệp đính kèm', values: [3] },
    });
    expect(channel({ senderKind: 'STAFF', attachmentCount: 1, attachmentKind: 'VIDEO' }).body).toEqual({
      key: 'Đã gửi một video',
    });
    expect(channel({ senderKind: 'GUEST', attachmentCount: 1 }).body).toEqual({ key: 'Đã gửi một tệp đính kèm' });
    expect(channel({ senderKind: 'BOT' })).toEqual(stored);
  });

  it('summarises a bottleneck without the raw process status', () => {
    expect(
      describeNotification({
        kind: 'PROCESS_BOTTLENECK',
        params: { processName: 'Dọn phòng', attentionCount: 2, status: 'ATTENTION' },
        ...stored,
      }),
    ).toEqual({
      title: { key: 'Điểm nghẽn quy trình' },
      body: { key: '{0}: {1} bước chậm', values: ['Dọn phòng', 2] },
    });
    expect(describeNotification({ kind: 'PROCESS_BOTTLENECK', params: null, ...stored })).toEqual({
      title: { key: 'Điểm nghẽn quy trình' },
      body: 'Stored body',
    });
  });

  it('names the booking and rooms of a guest checkout request, a source with no task behind it', () => {
    const item = {
      id: 'n',
      kind: 'CHECKOUT_REQUESTED',
      requestId: null,
      ...stored,
      params: { bookingId: 'b-1', bookingCode: 'BK-7', roomCodes: '101, 102' },
      createdAt: '2026-09-26T00:00:00Z',
      readAt: null,
      pushStatus: 'PENDING',
    };
    expect(notificationSchema.parse(item).kind).toBe('CHECKOUT_REQUESTED');
    expect(notificationSchema.safeParse({ ...item, requestId: 't' }).success).toBe(false);
    expect(describeNotification(notificationSchema.parse(item))).toEqual({
      title: { key: 'Khách yêu cầu trả phòng' },
      body: { key: 'Đặt phòng {0} · phòng {1}', values: ['BK-7', '101, 102'] },
    });
    expect(describeNotification({ kind: 'CHECKOUT_REQUESTED', params: null, ...stored })).toEqual({
      title: { key: 'Khách yêu cầu trả phòng' },
      body: 'Stored body',
    });
  });

  it('titles a returned task by kind and counts the tasks left at shift end, which has no source', () => {
    expect(describeNotification({ kind: 'TASK_RELEASED', params: { content: 'Thêm khăn' }, ...stored })).toEqual({
      title: { key: 'Công việc được trả về' },
      body: 'Thêm khăn',
    });
    const ending = {
      id: 'n',
      kind: 'WORK_SHIFT_ENDING',
      requestId: null,
      ...stored,
      params: { expectedEndAt: '2026-10-03T09:00:00Z', heldTaskCount: 2 },
      createdAt: '2026-10-03T08:45:00Z',
      readAt: null,
      pushStatus: 'PENDING',
    };
    expect(describeNotification(notificationSchema.parse(ending))).toEqual({
      title: { key: 'Ca làm sắp kết thúc' },
      body: { key: 'Bạn còn {0} việc chưa xong. Trả việc hoặc tăng ca.', values: [2] },
    });
    expect(notificationSchema.safeParse({ ...ending, requestId: 't' }).success).toBe(false);
    expect(notificationSchema.safeParse({ ...ending, kind: 'TASK_RELEASED' }).success).toBe(false);
    expect(describeNotification({ kind: 'WORK_SHIFT_ENDING', params: null, ...stored })).toEqual({
      title: { key: 'Ca làm sắp kết thúc' },
      body: 'Stored body',
    });
  });

  it('titles a guest QR hand-over by kind and names only its room, never the guest', () => {
    const params = { reservationId: 'stay-1', bookingId: 'b-1', roomCode: '101', guestName: 'Nguyễn Văn An' };
    const copy = describeNotification({ kind: 'GUEST_QR_READY', params, ...stored });
    expect(copy).toEqual({
      title: { key: 'Mã QR cho khách đã sẵn sàng' },
      body: { key: 'Phòng {0} · mở ứng dụng để đưa mã QR cho khách', values: ['101'] },
    });
    expect(JSON.stringify(copy)).not.toContain('Nguyễn');
    expect(describeNotification({ kind: 'GUEST_QR_READY', params: null, ...stored })).toEqual({
      title: { key: 'Mã QR cho khách đã sẵn sàng' },
      body: 'Stored body',
    });
  });

  it('names the hotel and the local lock time of a plan reminder, a sourceless Owner notice', () => {
    const params = { propertyName: 'Sông Hàn', expiresAt: '2026-11-01T03:00:00Z', expiresAtLocal: '10:00 01/11/2026' };
    const item = {
      id: 'n',
      kind: 'SUBSCRIPTION_EXPIRING',
      requestId: null,
      params,
      ...stored,
      createdAt: '2026-10-31T03:00:00Z',
      readAt: null,
      pushStatus: 'DONE',
    };
    expect(notificationSchema.parse(item).kind).toBe('SUBSCRIPTION_EXPIRING');
    expect(describeNotification({ kind: 'SUBSCRIPTION_EXPIRING', params, ...stored })).toEqual({
      title: { key: 'Gói StayFlow sắp hết hạn' },
      body: {
        key: '{0}: gói hết hạn lúc {1}. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.',
        values: ['Sông Hàn', '10:00 01/11/2026'],
      },
    });
    expect(describeNotification({ kind: 'SUBSCRIPTION_EXPIRING', params: null, ...stored }).body).toBe('Stored body');
  });

  it('titles a payable reminder by stage and names the supplier and the due date, a sourceless notice', () => {
    const params = {
      stage: 'DUE_SOON',
      debtId: 'debt-1',
      partyName: 'Cty Hoa Mai',
      remaining: 250000,
      dueDate: '2026-11-09',
    };
    const item = {
      id: 'n',
      kind: 'DEBT_DUE',
      requestId: null,
      params,
      ...stored,
      createdAt: '2026-11-08T03:00:00Z',
      readAt: null,
      pushStatus: 'DONE',
    };
    expect(notificationSchema.parse(item).kind).toBe('DEBT_DUE');
    expect(notificationSchema.safeParse({ ...item, ticketId: 'ticket-1' }).success).toBe(false);
    expect(notificationSchema.safeParse({ ...item, requestId: 'task' }).success).toBe(false);
    expect(describeNotification({ kind: 'DEBT_DUE', params, ...stored })).toEqual({
      title: { key: 'Công nợ sắp đến hạn trả' },
      body: { key: '{0} · hạn trả {1}', values: ['Cty Hoa Mai', '09/11/2026'] },
    });
    expect(
      describeNotification({ kind: 'DEBT_DUE', params: { ...params, stage: 'OVERDUE' }, ...stored }).title,
    ).toEqual({
      key: 'Công nợ quá hạn trả',
    });
    expect(describeNotification({ kind: 'DEBT_DUE', params: { ...params, dueDate: 'soon' }, ...stored }).body).toBe(
      'Stored body',
    );
    expect(describeNotification({ kind: 'DEBT_DUE', params: null, ...stored })).toEqual({
      title: 'Stored title',
      body: 'Stored body',
    });
  });
});

describe('Owner ticket notice copy', () => {
  it('names an Agency handler and leaves Admin to the default, previewing what was written', () => {
    const params = { ticketCode: 'TK26-0007', category: 'BUG', contentPreview: 'Hãy gửi ảnh nhé' };
    expect(
      describeNotification({
        kind: 'SUPPORT_TICKET_REPLIED',
        params: { ...params, handlerName: 'Đại lý An' },
        ...stored,
      }),
    ).toEqual({
      title: { key: '{0} đã trả lời ticket {1}', values: ['Đại lý An', 'TK26-0007'] },
      body: 'Hãy gửi ảnh nhé',
    });
    expect(describeNotification({ kind: 'SUPPORT_TICKET_REPLIED', params, ...stored })).toEqual({
      title: { key: 'Admin đã trả lời ticket {0}', values: ['TK26-0007'] },
      body: 'Hãy gửi ảnh nhé',
    });
  });

  it('words a status change with the label Support shows, and keeps stored text without params', () => {
    expect(
      describeNotification({
        kind: 'SUPPORT_TICKET_STATUS_CHANGED',
        params: { ticketCode: 'TK26-0007', status: 'COMPLETED' },
        ...stored,
      }),
    ).toEqual({
      title: { key: 'Ticket {0} đã cập nhật trạng thái', values: ['TK26-0007'] },
      body: { key: 'Đã hoàn thành' },
    });
    for (const kind of ['SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED'] as const) {
      expect(describeNotification({ kind, params: null, ...stored })).toEqual({
        title: 'Stored title',
        body: 'Stored body',
      });
    }
  });
});

describe('Admin notification copy', () => {
  const item = {
    id: 'n',
    kind: 'SUPPORT_TICKET_OPENED',
    ticketId: 't',
    ...stored,
    createdAt: '2026-09-24T00:00:00Z',
    readAt: null,
  };
  it('names the Agency and previews its request, and keeps stored text on rows without params', () => {
    const parsed = adminNotificationSchema.parse({
      ...item,
      params: { ticketCode: 'TK26-0001', agencyName: 'Acme', category: 'SUPPORT', contentPreview: 'Need help' },
    });
    expect(describeAdminNotification(parsed)).toEqual({
      title: { key: 'Ticket hỗ trợ mới từ {0}', values: ['Acme'] },
      body: 'Need help',
    });
    expect(describeAdminNotification(adminNotificationSchema.parse(item))).toEqual(stored);
    expect(adminNotificationSchema.safeParse({ ...item, kind: 'TASK_ASSIGNED' }).success).toBe(false);
  });

  it('names the hotel on a hotel ticket, the transfer and the hotel reply', () => {
    const params = { ticketCode: 'T-1', hotelName: 'Sea', category: 'BUG', contentPreview: 'Lift stuck' };
    const describe = (kind: string, overrides = {}) =>
      describeAdminNotification(
        adminNotificationSchema.parse({ ...item, kind, accommodationId: 'h', params, ...overrides }),
      );
    expect(describe('SUPPORT_TICKET_OPENED')).toEqual({
      title: { key: 'Ticket hỗ trợ mới từ {0}', values: ['Sea'] },
      body: 'Lift stuck',
    });
    expect(describe('SUPPORT_TICKET_TRANSFERRED')).toEqual({
      title: { key: 'Ticket {0} được chuyển cho bạn', values: ['T-1'] },
      body: 'Lift stuck',
    });
    expect(describe('SUPPORT_TICKET_REPLIED')).toEqual({
      title: { key: '{0} đã trả lời ticket {1}', values: ['Sea', 'T-1'] },
      body: 'Lift stuck',
    });
    expect(describe('SUPPORT_TICKET_REPLIED', { params: null })).toEqual(stored);
  });
});

describe('agency notification copy', () => {
  const item = {
    id: 'n',
    targetId: 't',
    accommodationId: null,
    ...stored,
    createdAt: '2026-10-12T00:00:00Z',
    readAt: null,
  };
  const describe = (kind: string, params: Record<string, string | number> | null, overrides = {}) =>
    describeAgencyNotification(agencyNotificationSchema.parse({ ...item, ...overrides, kind, params }));

  it('names the hotel on its tickets and Admin on the Agency own ticket', () => {
    const hotel = { ticketCode: 'T-1', hotelName: 'Sea', category: 'USAGE', contentPreview: 'Help' };
    expect(describe('SUPPORT_TICKET_OPENED', hotel, { accommodationId: 'h' })).toEqual({
      title: { key: 'Ticket hỗ trợ mới từ {0}', values: ['Sea'] },
      body: 'Help',
    });
    expect(describe('SUPPORT_TICKET_REPLIED', hotel, { accommodationId: 'h' }).title).toEqual({
      key: '{0} đã trả lời ticket {1}',
      values: ['Sea', 'T-1'],
    });
    expect(describe('SUPPORT_TICKET_REPLIED', { ticketCode: 'T-2', contentPreview: 'Done' })).toEqual({
      title: { key: 'Admin đã trả lời ticket {0}', values: ['T-2'] },
      body: 'Done',
    });
    expect(describe('SUPPORT_TICKET_STATUS_CHANGED', { ticketCode: 'T-2', status: 'COMPLETED' })).toEqual({
      title: { key: 'Ticket {0} đã cập nhật trạng thái', values: ['T-2'] },
      body: { key: 'Đã hoàn thành' },
    });
  });

  it('describes trial requests and received hotels, and keeps stored text without params', () => {
    expect(describe('TRIAL_REQUEST_RELEASED', { requestCode: 'TR-1', fullName: 'An' })).toEqual({
      title: { key: 'Yêu cầu dùng thử {0} được mở lại', values: ['TR-1'] },
      body: 'TR-1 · An',
    });
    expect(
      describe('AGENCY_CLIENTS_TRANSFERRED', { count: 3, fromAgencyName: 'Miền Trung' }, { targetId: null }).title,
    ).toEqual({ key: 'Bạn vừa nhận {0} khách sạn từ {1}', values: [3, 'Miền Trung'] });
    expect(describe('TRIAL_REQUEST_SUBMITTED', null)).toEqual(stored);
    expect(agencyNotificationSchema.safeParse({ ...item, kind: 'TASK_ASSIGNED' }).success).toBe(false);
  });

  it('reminds the managing Agency of a hotel plan that expires soon', () => {
    const params = { propertyName: 'Sông Hàn', expiresAt: '2026-11-01T03:00:00Z', expiresAtLocal: '10:00 01/11/2026' };
    expect(describe('SUBSCRIPTION_EXPIRING', params, { targetId: 'h', accommodationId: 'h' })).toEqual({
      title: { key: 'Gói StayFlow sắp hết hạn' },
      body: {
        key: '{0}: gói hết hạn lúc {1}. Theo dõi yêu cầu gia hạn của chủ cơ sở.',
        values: ['Sông Hàn', '10:00 01/11/2026'],
      },
    });
  });
});

it('localizes a submitted Agency plan request and preserves the supplied names', () => {
  const item = { kind: 'SUBSCRIPTION_REQUEST_SUBMITTED' as const, ...stored };
  expect(agencyNotificationSchema.shape.kind.parse(item.kind)).toBe(item.kind);
  expect(
    describeAgencyNotification({
      ...item,
      params: { propertyNames: 'Song Han · An Nhien', planName: 'Business', months: 3 },
    }),
  ).toEqual({
    title: { key: 'Có yêu cầu gói StayFlow mới' },
    body: {
      key: '{0} · {1} · {2} tháng. Xem yêu cầu để duyệt và chuyển StayFlow kích hoạt.',
      values: ['Song Han · An Nhien', 'Business', 3],
    },
  });
  expect(describeAgencyNotification({ ...item, params: null })).toEqual(stored);
});

it('validates an Admin forwarded plan request and retains stored fallback text', () => {
  const item = {
    id: 'notice',
    kind: 'SUBSCRIPTION_REQUEST_FORWARDED',
    ticketId: null,
    subscriptionRequestId: 'request',
    accommodationId: null,
    ...stored,
    createdAt: '2026-11-16T00:00:00Z',
    readAt: null,
    params: { agencyName: 'Agency One', propertyNames: 'Hotel A · Hotel B', planName: 'Business', months: 3 },
  };
  expect(describeAdminNotification(adminNotificationSchema.parse(item))).toEqual(stored);
  expect(describeAdminNotification(adminNotificationSchema.parse({ ...item, params: null }))).toEqual(stored);
  for (const invalid of [
    { subscriptionRequestId: null },
    { subscriptionRequestId: '' },
    { ticketId: 'ticket' },
    { accommodationId: 'hotel' },
    { kind: 'SUPPORT_TICKET_OPENED' },
  ])
    expect(adminNotificationSchema.safeParse({ ...item, ...invalid }).success).toBe(false);
});
