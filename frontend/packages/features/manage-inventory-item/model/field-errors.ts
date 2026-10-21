import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import type { ItemGroup, ItemType } from '@repo/entities/inventory';
import { createItemInputSchema } from './manage-inventory-item';

/** Catalog item editor fields in visual order. */
export const inventoryItemFieldOrder = ['name', 'unit', 'price', 'lowThreshold'] as const;
export type InventoryItemField = (typeof inventoryItemFieldOrder)[number];

/**
 * Why `createItemInputSchema` (the rules an update shares) refuses the item the editor would send, by field. `price` and
 * `lowThreshold` are the parsed texts (null when unreadable); goods must state a unit while a service's empty unit is
 * left out for the backend default, and the low stock threshold only applies to goods, as the editor sends them.
 */
export function inventoryItemFieldErrors(input: {
  name: string;
  type: ItemType;
  group: ItemGroup;
  unit: string;
  priceText: string;
  price: number | null;
  hasVat: boolean;
  lowThreshold: number | null;
}): FieldErrors<InventoryItemField> {
  const goods = input.type === 'GOODS';
  const request = {
    name: input.name,
    type: input.type,
    group: input.group,
    ...(goods || input.unit.trim() ? { unit: input.unit } : {}),
    price: input.price,
    hasVat: input.hasVat,
    ...(goods && input.lowThreshold !== null ? { lowThreshold: input.lowThreshold } : {}),
  };
  const errors = zodFieldErrors(createItemInputSchema.safeParse(request).error, inventoryItemFieldOrder, {
    name: textFieldCopy({ key: 'Nhập tên mặt hàng.' }),
    // A service's blank unit is left out, so only goods can be refused for lacking one.
    unit: textFieldCopy({ key: 'Nhập đơn vị tính.' }),
    price: () =>
      input.price === null && !input.priceText.trim()
        ? { key: 'Nhập giá bán của mặt hàng.' }
        : { key: 'Số tiền không hợp lệ. Nhập số nguyên, không âm (VND).' },
    lowThreshold: { key: 'Nhập số nguyên từ 0.' },
  });
  // Unreadable threshold text is never sent, so the schema cannot see it.
  if (goods && input.lowThreshold === null) errors.lowThreshold ??= { key: 'Nhập số nguyên từ 0.' };
  return errors;
}
