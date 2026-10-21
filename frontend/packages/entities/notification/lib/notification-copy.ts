import type { Message } from '@repo/shared/i18n';
import type { Notification } from '../model/notification';
import type { AdminNotification } from '../model/admin-notification';
import type { AgencyNotification } from '../model/agency-notification';

/** Source copy for an inbox item: a `Message` the app translates, or backend/user text shown as-is. */
export interface NotificationCopy {
  title: Message | string;
  body: Message | string;
}

const taskTitles: Readonly<Record<string, Message>> = {
  TASK_AVAILABLE: { key: 'Có công việc mới' },
  TASK_REMINDER: { key: 'Nhắc công việc' },
  TASK_PROCESSING_REMINDER: { key: 'Nhắc xử lý công việc' },
  TASK_PROCESSING_OVERDUE: { key: 'Công việc quá hạn xử lý' },
  TASK_ESCALATED: { key: 'Công việc cần phân công' },
  TASK_ASSIGNED: { key: 'Bạn được giao công việc' },
  TASK_RESUMED: { key: 'Có thể tiếp tục dọn phòng' },
  TASK_RELEASED: { key: 'Công việc được trả về' },
  TASK_COMPLETED: { key: 'Công việc đã hoàn tất' },
  // The body is the guest's own message, after the room number (REQ-04).
  TASK_GUEST_MESSAGE: { key: 'Khách nhắn về yêu cầu chưa có người nhận' },
};
const senderKinds: Readonly<Record<string, Message>> = { GUEST: { key: 'Khách' }, STAFF: { key: 'Nhân viên' } };
const attachmentKinds: Readonly<Record<string, Message>> = {
  IMAGE: { key: 'Đã gửi một hình ảnh' },
  VIDEO: { key: 'Đã gửi một video' },
  FILE: { key: 'Đã gửi một tệp đính kèm' },
};
const bottleneckTitle: Message = { key: 'Điểm nghẽn quy trình' };
const checkoutRequestedTitle: Message = { key: 'Khách yêu cầu trả phòng' };
const shiftEndingTitle: Message = { key: 'Ca làm sắp kết thúc' };
const guestQrTitle: Message = { key: 'Mã QR cho khách đã sẵn sàng' };
// The labels Support shows for the same statuses.
const ticketStatuses: Readonly<Record<string, Message>> = {
  ACCEPTED: { key: 'Đang xử lý' },
  COMPLETED: { key: 'Đã hoàn thành' },
};
const subscriptionExpiringTitle: Message = { key: 'Gói StayFlow sắp hết hạn' };
const debtDueTitles: Readonly<Record<string, Message>> = {
  DUE_SOON: { key: 'Công nợ sắp đến hạn trả' },
  OVERDUE: { key: 'Công nợ quá hạn trả' },
};

/** A plan reminder names the hotel and its local lock time, e.g. `10:00 01/01/2027`. */
function subscriptionExpiring(
  item: { params?: Notification['params']; body: string },
  audience: 'OWNER' | 'AGENCY',
): NotificationCopy {
  const property = text(item.params?.propertyName);
  const expiresAt = text(item.params?.expiresAtLocal);
  return {
    title: subscriptionExpiringTitle,
    body:
      property && expiresAt
        ? audience === 'OWNER'
          ? {
              key: '{0}: gói hết hạn lúc {1}. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.',
              values: [property, expiresAt],
            }
          : { key: '{0}: gói hết hạn lúc {1}. Theo dõi yêu cầu gia hạn của chủ cơ sở.', values: [property, expiresAt] }
        : item.body,
  };
}

/** A payable reminder names the supplier and the due date, `2026-11-09` read as `09/11/2026`. */
function debtDue(item: { params?: Notification['params']; title: string; body: string }): NotificationCopy {
  const title = debtDueTitles[text(item.params?.stage) ?? ''];
  const partyName = text(item.params?.partyName);
  const dueDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(item.params?.dueDate) ?? '');
  if (!title) return { title: item.title, body: item.body };
  return {
    title,
    body:
      partyName && dueDate
        ? { key: '{0} · hạn trả {1}', values: [partyName, `${dueDate[3]}/${dueDate[2]}/${dueDate[1]}`] }
        : item.body,
  };
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const count = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;

/**
 * Inbox copy in the reader's language, built from the item's `params`. Rows without `params`
 * (written before they existed) keep the stored title and body; user content is never translated. A task with a room
 * reads "P.107 · <content>".
 * A bottleneck, guest checkout request, shift-ending or guest QR title depends only on its kind, so it is translated for
 * old rows too. A guest QR body names the room only, as its push does.
 */
export function describeNotification(item: Pick<Notification, 'kind' | 'params' | 'title' | 'body'>): NotificationCopy {
  const params = item.params;
  if (item.kind === 'PROCESS_BOTTLENECK') {
    const processName = text(params?.processName);
    const attention = params ? count(params.attentionCount) : null;
    return {
      title: bottleneckTitle,
      body: processName && attention ? { key: '{0}: {1} bước chậm', values: [processName, attention] } : item.body,
    };
  }
  if (item.kind === 'CHECKOUT_REQUESTED') {
    const bookingCode = text(params?.bookingCode);
    const roomCodes = text(params?.roomCodes);
    return {
      title: checkoutRequestedTitle,
      body:
        bookingCode && roomCodes ? { key: 'Đặt phòng {0} · phòng {1}', values: [bookingCode, roomCodes] } : item.body,
    };
  }
  if (item.kind === 'WORK_SHIFT_ENDING') {
    const held = params ? count(params.heldTaskCount) : null;
    return {
      title: shiftEndingTitle,
      body: held ? { key: 'Bạn còn {0} việc chưa xong. Trả việc hoặc tăng ca.', values: [held] } : item.body,
    };
  }
  if (item.kind === 'SUPPORT_TICKET_REPLIED' || item.kind === 'SUPPORT_TICKET_STATUS_CHANGED') {
    // What the party handling the hotel's ticket tells its Owner: an Agency is named, Admin is the default.
    const ticketCode = text(params?.ticketCode);
    const preview = text(params?.contentPreview) ?? item.body;
    if (!ticketCode) return { title: item.title, body: item.body };
    if (item.kind === 'SUPPORT_TICKET_STATUS_CHANGED') {
      const status = ticketStatuses[text(params?.status) ?? ''];
      return status
        ? { title: { key: 'Ticket {0} đã cập nhật trạng thái', values: [ticketCode] }, body: status }
        : { title: item.title, body: item.body };
    }
    const handlerName = text(params?.handlerName);
    return {
      title: handlerName
        ? { key: '{0} đã trả lời ticket {1}', values: [handlerName, ticketCode] }
        : { key: 'Admin đã trả lời ticket {0}', values: [ticketCode] },
      body: preview,
    };
  }
  if (item.kind === 'GUEST_QR_READY') {
    const roomCode = text(params?.roomCode);
    return {
      title: guestQrTitle,
      body: roomCode ? { key: 'Phòng {0} · mở ứng dụng để đưa mã QR cho khách', values: [roomCode] } : item.body,
    };
  }
  if (item.kind === 'SUBSCRIPTION_EXPIRING') return subscriptionExpiring(item, 'OWNER');
  if (item.kind === 'DEBT_DUE') return debtDue(item);
  if (!params) return { title: item.title, body: item.body };
  const taskTitle = taskTitles[item.kind];
  if (taskTitle) {
    // The room number tells apart the identical system tasks of different rooms; older rows carry none.
    const content = text(params.content) ?? item.body;
    const roomCode = text(params.roomCode);
    return { title: taskTitle, body: roomCode ? { key: 'P.{0} · {1}', values: [roomCode, content] } : content };
  }
  if (item.kind !== 'CHANNEL_MESSAGE') return { title: item.title, body: item.body };
  const sender = text(params.senderName) ?? senderKinds[String(params.senderKind)] ?? item.title;
  const attachments = count(params.attachmentCount);
  const body =
    text(params.text) ??
    (attachments === null
      ? item.body
      : attachments > 1
        ? { key: 'Đã gửi {0} tệp đính kèm', values: [attachments] }
        : (attachmentKinds[String(params.attachmentKind)] ?? attachmentKinds.FILE!));
  return { title: sender, body };
}

/**
 * Admin inbox copy: a new ticket names its Agency or hotel, a transfer and a hotel reply name the ticket; every item
 * previews the request. Old rows keep stored text.
 */
export function describeAdminNotification(
  item: Pick<AdminNotification, 'kind' | 'params' | 'title' | 'body'>,
): NotificationCopy {
  const ticketCode = text(item.params?.ticketCode);
  const sender = text(item.params?.agencyName) ?? text(item.params?.hotelName);
  const body = text(item.params?.contentPreview) ?? item.body;
  switch (item.kind) {
    case 'SUPPORT_TICKET_OPENED':
      return { title: sender ? { key: 'Ticket hỗ trợ mới từ {0}', values: [sender] } : item.title, body };
    case 'SUPPORT_TICKET_TRANSFERRED':
      return {
        title: ticketCode ? { key: 'Ticket {0} được chuyển cho bạn', values: [ticketCode] } : item.title,
        body,
      };
    case 'SUPPORT_TICKET_REPLIED':
      return {
        title: sender && ticketCode ? { key: '{0} đã trả lời ticket {1}', values: [sender, ticketCode] } : item.title,
        body,
      };
  }
  return { title: item.title, body: item.body };
}

/**
 * Agency inbox copy from `params`; rows without them keep the stored English title and body. Ticket content and
 * names are shown as written.
 */
export function describeAgencyNotification(
  item: Pick<AgencyNotification, 'kind' | 'params' | 'title' | 'body'>,
): NotificationCopy {
  const params = item.params;
  const ticketCode = text(params?.ticketCode);
  const hotelName = text(params?.hotelName);
  const requestCode = text(params?.requestCode);
  const preview = text(params?.contentPreview);
  const fallback = { title: item.title, body: item.body };
  switch (item.kind) {
    case 'SUPPORT_TICKET_OPENED':
      return hotelName
        ? { title: { key: 'Ticket hỗ trợ mới từ {0}', values: [hotelName] }, body: preview ?? item.body }
        : fallback;
    case 'SUPPORT_TICKET_TRANSFERRED':
      return ticketCode
        ? { title: { key: 'Ticket {0} được chuyển cho bạn', values: [ticketCode] }, body: preview ?? item.body }
        : fallback;
    case 'SUPPORT_TICKET_REPLIED':
      if (!ticketCode) return fallback;
      return {
        title: hotelName
          ? { key: '{0} đã trả lời ticket {1}', values: [hotelName, ticketCode] }
          : { key: 'Admin đã trả lời ticket {0}', values: [ticketCode] },
        body: preview ?? item.body,
      };
    case 'SUPPORT_TICKET_STATUS_CHANGED': {
      const status = ticketStatuses[text(params?.status) ?? ''];
      return ticketCode && status
        ? { title: { key: 'Ticket {0} đã cập nhật trạng thái', values: [ticketCode] }, body: status }
        : fallback;
    }
    case 'TRIAL_REQUEST_SUBMITTED':
    case 'TRIAL_REQUEST_RELEASED': {
      if (!requestCode) return fallback;
      const fullName = text(params?.fullName);
      return {
        title:
          item.kind === 'TRIAL_REQUEST_SUBMITTED'
            ? { key: 'Có yêu cầu dùng thử mới' }
            : { key: 'Yêu cầu dùng thử {0} được mở lại', values: [requestCode] },
        body: fullName ? `${requestCode} · ${fullName}` : requestCode,
      };
    }
    case 'AGENCY_CLIENTS_TRANSFERRED': {
      const hotels = count(params?.count);
      const from = text(params?.fromAgencyName);
      return hotels && from
        ? { title: { key: 'Bạn vừa nhận {0} khách sạn từ {1}', values: [hotels, from] }, body: '' }
        : fallback;
    }
    case 'SUBSCRIPTION_REQUEST_SUBMITTED': {
      const properties = text(params?.propertyNames);
      const plan = text(params?.planName);
      const months = count(params?.months);
      return properties && plan && months
        ? {
            title: { key: 'Có yêu cầu gói StayFlow mới' },
            body: {
              key: '{0} · {1} · {2} tháng. Xem yêu cầu để duyệt và chuyển StayFlow kích hoạt.',
              values: [properties, plan, months],
            },
          }
        : fallback;
    }
    case 'SUBSCRIPTION_EXPIRING':
      return subscriptionExpiring(item, 'AGENCY');
  }
}
