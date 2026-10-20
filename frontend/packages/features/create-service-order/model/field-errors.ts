import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { serviceOrderContentSchema } from './create-service-order';

/** A service order draft's checked fields, in visual order: where it is charged, its goods, the guest, then the note. */
export const serviceOrderFieldOrder = ['target', 'items', 'customerName', 'note'] as const;
export type ServiceOrderField = (typeof serviceOrderFieldOrder)[number];
const contentFieldOrder = ['items', 'customerName', 'note'] as const;

/**
 * Why `serviceOrderContentSchema` refuses what the order form sends (`serviceOrderDraft(...).items` and the texts the
 * form shows), by field, plus two rules the schema cannot see: a line whose item has no catalog price
 * (`serviceOrderDraft(...).valid`) and the in-house stay or booking a room charge needs (`target`).
 */
export function serviceOrderFieldErrors(input: {
  items: readonly { itemId: string; qty: number }[];
  itemsValid: boolean;
  customerName?: string;
  note?: string;
  target?: 'reservation' | 'booking' | null;
}): FieldErrors<ServiceOrderField> {
  const content = zodFieldErrors(
    serviceOrderContentSchema.safeParse({
      items: input.items,
      ...(input.customerName === undefined ? {} : { customerName: input.customerName }),
      ...(input.note === undefined ? {} : { note: input.note }),
    }).error,
    contentFieldOrder,
    {
      items: (issue) =>
        issue.path.length > 1
          ? { key: 'Mỗi mặt hàng cần số lượng từ 1.' }
          : issue.code === 'too_big'
            ? { key: 'Tối đa {0} mặt hàng.', values: [Number(issue.maximum)] }
            : { key: 'Thêm ít nhất một mặt hàng.' },
      customerName: textFieldCopy({ key: 'Tối đa {0} ký tự.' }),
      note: { key: 'Ghi chú tối đa 500 ký tự.' },
    },
  );
  const errors: FieldErrors<ServiceOrderField> = { ...content };
  if (input.target === 'reservation') errors.target = { key: 'Chọn phòng đang ở để tính tiền.' };
  if (input.target === 'booking') errors.target = { key: 'Chọn đặt phòng đang ở để tính tiền.' };
  // A line of an item the catalog no longer prices passes the schema; the catalog is only known here.
  if (input.items.length && !input.itemsValid) errors.items ??= { key: 'Mỗi mặt hàng cần số lượng từ 1.' };
  return errors;
}
