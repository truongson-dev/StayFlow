import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import {
  parseStockDisposition,
  stockDispositionItems,
  stockDispositionSchema,
  type RemovedOrderGood,
  type StockDispositionDraft,
} from './stock-disposition';
import { cancelOrderReasonSchema, updateOrderInputSchema } from './update-service-order';

/** An order edit's own fields in visual order: the goods, then the note. */
export const orderEditFieldOrder = ['items', 'note'] as const;
export type OrderEditField = (typeof orderEditFieldOrder)[number];

/**
 * Why `updateOrderInputSchema` refuses the goods and note an edit sends, by field. `items` are the parsed lines
 * (unreadable quantities as 0); `itemsValid: false` adds what only a form that checks prices knows, a line the
 * catalog cannot price.
 */
export function orderEditFieldErrors(input: {
  items: readonly { itemId: string; qty: number }[];
  itemsValid?: boolean;
  note: string;
}): FieldErrors<OrderEditField> {
  const errors = zodFieldErrors(
    updateOrderInputSchema.pick({ items: true, note: true }).safeParse({ items: input.items, note: input.note }).error,
    orderEditFieldOrder,
    {
      items: (issue) =>
        issue.path.length > 1
          ? { key: 'Mỗi mặt hàng cần số lượng từ 1.' }
          : issue.code === 'too_big'
            ? { key: 'Tối đa {0} mặt hàng.', values: [Number(issue.maximum)] }
            : { key: 'Thêm ít nhất một mặt hàng.' },
      note: { key: 'Ghi chú tối đa 500 ký tự.' },
    },
  );
  // A line of an item the catalog no longer prices passes the schema; the catalog is only known here.
  if (input.items.length && input.itemsValid === false) errors.items ??= { key: 'Mỗi mặt hàng cần số lượng từ 1.' };
  return errors;
}

/** How removed goods are handled: the three quantities, then the reason the disposition carries. */
export const stockFieldOrder = ['stock', 'reason'] as const;
export type StockField = (typeof stockFieldOrder)[number];

const unmatched = { key: 'Số hàng xử lý chưa khớp: nhập cả ba số, tổng phải bằng số lượng giảm.' };
const stockCopy: FieldErrorCopy<StockField> = {
  stock: unmatched,
  reason: (issue) => (issue.code === 'too_big' ? { key: 'Lý do tối đa 500 ký tự.' } : { key: 'Nhập lý do.' }),
};

/**
 * Why `stockDispositionSchema` refuses the disposition of removed goods (or, with no goods removed,
 * `cancelOrderReasonSchema` the reason a cancel needs: `reasonRequired`), by field, plus the rule only the removed goods
 * know: the three quantities of each add up to its removed quantity.
 */
export function stockFieldErrors(input: {
  removed: readonly RemovedOrderGood[];
  draft: StockDispositionDraft;
  reason: string;
  reasonRequired: boolean;
}): FieldErrors<StockField> {
  if (!input.removed.length)
    return input.reasonRequired
      ? zodFieldErrors(
          cancelOrderReasonSchema.safeParse(input.reason).error,
          stockFieldOrder,
          stockCopy,
          () => 'reason',
        )
      : {};
  const errors = zodFieldErrors(
    stockDispositionSchema.safeParse({ reason: input.reason, items: stockDispositionItems(input.removed, input.draft) })
      .error,
    stockFieldOrder,
    stockCopy,
    (path) => (path[0] === 'reason' ? 'reason' : 'stock'),
  );
  if (!parseStockDisposition(input.removed, input.draft, 'reason')) errors.stock ??= unmatched;
  return errors;
}
