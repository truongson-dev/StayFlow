import { z } from 'zod';
const id = z.string().min(1).max(1024);
export const notificationKindSchema = z.enum([
  'TASK_AVAILABLE',
  'TASK_REMINDER',
  'TASK_PROCESSING_REMINDER',
  'TASK_PROCESSING_OVERDUE',
  'TASK_ESCALATED',
  'TASK_ASSIGNED',
  'TASK_RESUMED',
  'CHANNEL_MESSAGE',
  'PROCESS_BOTTLENECK',
  'CHECKOUT_REQUESTED',
  'TASK_RELEASED',
  'TASK_COMPLETED',
  'TASK_GUEST_MESSAGE',
  'WORK_SHIFT_ENDING',
  'GUEST_QR_READY',
  'SUPPORT_TICKET_REPLIED',
  'SUPPORT_TICKET_STATUS_CHANGED',
  'SUBSCRIPTION_EXPIRING',
  'DEBT_DUE',
]);
export type NotificationKind = z.infer<typeof notificationKindSchema>;
/**
 * What the party handling a hotel's Support ticket tells its Owner. They live in the Owner's Console inbox only: they name
 * a ticket instead of a task, channel or process, and are never pushed to a phone.
 */
export const OWNER_TICKET_NOTIFICATION_KINDS: readonly NotificationKind[] = [
  'SUPPORT_TICKET_REPLIED',
  'SUPPORT_TICKET_STATUS_CHANGED',
];
/** The Owner's hotel inbox: process bottlenecks, the one-day plan expiry reminder and the supplier payable reminders. */
const OWNER_INBOX_KINDS: readonly NotificationKind[] = ['PROCESS_BOTTLENECK', 'SUBSCRIPTION_EXPIRING', 'DEBT_DUE'];
/** A process-monitoring inbox leaves every notice that requires operational task/chat handling unread. */
export const PROCESS_MONITORING_EXCLUDED_KINDS: readonly NotificationKind[] = notificationKindSchema.options.filter(
  (kind) => !OWNER_INBOX_KINDS.includes(kind),
);
/**
 * The Owner's Console bell shows process bottlenecks, the plan expiry reminder, the payable reminders and its hotel's
 * ticket notices, and nothing else.
 */
export const OWNER_CONSOLE_EXCLUDED_KINDS: readonly NotificationKind[] = PROCESS_MONITORING_EXCLUDED_KINDS.filter(
  (kind) => !OWNER_TICKET_NOTIFICATION_KINDS.includes(kind),
);
/**
 * Kinds answered on the staff member's phone only. The Extension (see [EXTENSION_EXCLUDED_NOTIFICATION_KINDS]) neither
 * lists, counts, alerts nor reads them: a guest QR hand-over the desk marked read would never pop up on the phone.
 */
export const PHONE_ONLY_NOTIFICATION_KINDS: readonly NotificationKind[] = ['GUEST_QR_READY'];
/**
 * What the Android app leaves out of its inbox, unread count and read-all. An Owner can sign in on the phone, but a
 * ticket notice names a ticket the app cannot open: it is read in the Console, so it stays unread there.
 */
export const MOBILE_EXCLUDED_NOTIFICATION_KINDS: readonly NotificationKind[] = OWNER_TICKET_NOTIFICATION_KINDS;
/**
 * What the Extension leaves out of its inbox, unread count, badge, desktop alerts and read-all: the phone's guest QR
 * hand-over and the Console's ticket notices.
 */
export const EXTENSION_EXCLUDED_NOTIFICATION_KINDS: readonly NotificationKind[] = [
  ...PHONE_ONLY_NOTIFICATION_KINDS,
  ...OWNER_TICKET_NOTIFICATION_KINDS,
];
/**
 * Kinds without a source id: a checkout request names its booking in `params`, a guest QR hand-over its stay; a shift
 * warning is the reader's own, a plan reminder the hotel's, a payable reminder names its debt in `params.debtId`. A kind
 * in `sourcelessTargets` maps to the target the phone answers it with; the plan reminder has no phone screen of its
 * own.
 */
const sourcelessTargets = new Map<NotificationKind, 'checkout' | 'shift' | 'guest-qr' | 'debt'>([
  ['CHECKOUT_REQUESTED', 'checkout'],
  ['WORK_SHIFT_ENDING', 'shift'],
  ['GUEST_QR_READY', 'guest-qr'],
  ['DEBT_DUE', 'debt'],
]);
const sourceless = new Set<NotificationKind>([...sourcelessTargets.keys(), 'SUBSCRIPTION_EXPIRING']);
export const notificationSchema = z
  .object({
    id,
    kind: notificationKindSchema,
    requestId: id.nullable(),
    channelId: id.nullish(),
    messageId: id.nullish(),
    processId: id.nullish(),
    /** The Support ticket of an Owner ticket notice. */
    ticketId: id.nullish(),
    title: z.string(),
    body: z.string(),
    /** Values for rendering the item in the reader's language; null on rows written before they existed. */
    params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).nullish(),
    createdAt: z.iso.datetime({ offset: true }),
    readAt: z.iso.datetime({ offset: true }).nullable(),
    pushStatus: z.enum(['PENDING', 'DONE', 'CANCELLED', 'NOT_REQUESTED']),
  })
  .refine(
    (value) =>
      value.kind === 'CHANNEL_MESSAGE'
        ? value.requestId === null && !!value.channelId && !!value.messageId && !value.processId && !value.ticketId
        : value.kind === 'PROCESS_BOTTLENECK'
          ? value.requestId === null && !value.channelId && !value.messageId && !!value.processId && !value.ticketId
          : OWNER_TICKET_NOTIFICATION_KINDS.includes(value.kind)
            ? value.requestId === null && !value.channelId && !value.messageId && !value.processId && !!value.ticketId
            : sourceless.has(value.kind)
              ? value.requestId === null && !value.channelId && !value.messageId && !value.processId && !value.ticketId
              : !!value.requestId && !value.channelId && !value.messageId && !value.processId && !value.ticketId,
    'Invalid notification source',
  );
export const notificationPageSchema = z.object({
  // A kind added after this build is skipped, so an older app keeps its inbox; a known kind is still validated.
  items: z
    .array(z.unknown())
    .transform((items) =>
      items.filter(
        (item) =>
          !(item && typeof item === 'object' && 'kind' in item) || notificationKindSchema.safeParse(item.kind).success,
      ),
    )
    .pipe(z.array(notificationSchema)),
  nextCursor: z.string().nullable(),
});
export const unreadNotificationCountSchema = z.object({
  count: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});
export type Notification = z.infer<typeof notificationSchema>;
export type NotificationPage = z.infer<typeof notificationPageSchema>;
/** `recipientId` is the staff or Owner the push was addressed to. */
export type NotificationTarget = { accommodationId: string; notificationId?: string; recipientId?: string } & (
  | { kind: 'channel'; channelId: string; messageId: string }
  | { kind: 'task'; requestId: string }
  | { kind: 'process'; processId: string }
  | { kind: 'shift' }
  | { kind: 'guest-qr' }
  /** Reception answers a checkout request at the desk; the phone only lists it and marks it read. */
  | { kind: 'checkout' }
  /** The Console settles a payable; the phone only lists the reminder and marks it read. */
  | { kind: 'debt' }
);
const targetSchema = z.object({
  kind: notificationKindSchema,
  accommodationId: id,
  notificationId: id.optional(),
  staffId: id.optional(),
  ownerId: id.optional(),
  requestId: id.nullish(),
  channelId: id.nullish(),
  messageId: id.nullish(),
  processId: id.nullish(),
});
/** Parses untrusted push data. App must additionally verify the current recipient and accommodation. */
export function parseNotificationTarget(input: unknown): NotificationTarget | null {
  const result = targetSchema.safeParse(input);
  if (!result.success) return null;
  const value = result.data;
  if (value.staffId !== undefined && value.ownerId !== undefined) return null;
  const base = {
    accommodationId: value.accommodationId,
    notificationId: value.notificationId,
    recipientId: value.staffId ?? value.ownerId,
  };
  if (value.kind === 'CHANNEL_MESSAGE')
    return value.channelId && value.messageId && !value.requestId && !value.processId
      ? { ...base, kind: 'channel', channelId: value.channelId, messageId: value.messageId }
      : null;
  if (value.kind === 'PROCESS_BOTTLENECK')
    return value.processId && !value.requestId && !value.channelId && !value.messageId
      ? { ...base, kind: 'process', processId: value.processId }
      : null;
  const sourcelessTarget = sourcelessTargets.get(value.kind);
  if (sourcelessTarget)
    return !value.requestId && !value.channelId && !value.messageId && !value.processId
      ? { ...base, kind: sourcelessTarget }
      : null;
  return value.requestId && !value.channelId && !value.messageId && !value.processId
    ? { ...base, kind: 'task', requestId: value.requestId }
    : null;
}
