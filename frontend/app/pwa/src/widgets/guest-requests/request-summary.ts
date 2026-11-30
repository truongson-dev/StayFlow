import {
  guestOrderItemsText,
  guestOrderSettlementLabels,
  guestOrderTitle,
  type GuestOrder,
} from '@repo/entities/guest-minimart';
import type { Task } from '@repo/entities/task';
import type { Locale, Message } from '@repo/shared/i18n';
// Relative, like other unit-tested PWA modules, so vitest resolves it without the Next.js alias.
import { formatPrice } from '../../shared/lib';

/**
 * What a request asks for, line by line, in the guest's language. A minimart order is told from its own data, since
 * its task text is the staff's Vietnamese work note; any other request reads as the guest wrote it.
 */
export function requestSummary(
  task: Pick<Task, 'content'>,
  order: GuestOrder | undefined,
  message: (value: Message) => string,
  locale: Locale,
): string[] {
  if (!order) return [task.content];
  return [
    `${message(guestOrderTitle(order))}: ${guestOrderItemsText(order)}`,
    `${formatPrice(order.total, locale)} · ${message(guestOrderSettlementLabels[order.settlement])}`,
    ...(order.note ? [message({ key: 'Ghi chú: {0}', values: [order.note] })] : []),
  ];
}
