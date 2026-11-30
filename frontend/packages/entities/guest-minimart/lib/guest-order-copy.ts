import type { Message } from '@repo/shared/i18n';
import type { GuestOrder, GuestOrderSettlement } from '../model/guest-minimart.schema';

/** How the guest settles an order, as Vietnamese source copy each app translates. */
export const guestOrderSettlementLabels: Readonly<Record<GuestOrderSettlement, Message>> = {
  CASH: { key: 'Trả tiền mặt khi nhận' },
  ROOM: { key: 'Ghi vào phòng' },
};

/**
 * The minimart order a guest request delivers. Such a request is shown from the order's own data in the guest's
 * language; its task text is the staff's Vietnamese work note.
 */
export function guestOrderOfTask<T extends Pick<GuestOrder, 'taskId'>>(
  orders: readonly T[] | undefined,
  taskId: string,
): T | undefined {
  return orders?.find((order) => order.taskId === taskId);
}

/** "Đơn SO26-0001", translated by the app. */
export function guestOrderTitle(order: Pick<GuestOrder, 'code'>): Message {
  return { key: 'Đơn {0}', values: [order.code] };
}

/** The ordered lines as catalog names and quantities, e.g. "Coca × 2, Bia × 1"; item names are hotel data. */
export function guestOrderItemsText(order: Pick<GuestOrder, 'items'>): string {
  return order.items.map((line) => `${line.itemName} × ${line.qty}`).join(', ');
}
