import type { Message } from '@repo/shared/i18n';

/** The sheet titles of the template, by the backend's sheet key (`ImportSheet.title`). */
export const importSheetTitles: Readonly<Record<string, Message>> = {
  FLOORS: { key: 'Tầng' },
  ROOM_TYPES: { key: 'Hạng phòng' },
  ROOMS: { key: 'Phòng' },
  ITEMS: { key: 'Mặt hàng' },
  SUPPLIERS: { key: 'Nhà cung cấp' },
};

/** The column titles of the template, by the backend's column key (`ImportColumn.header`). */
export const importColumnTitles: Readonly<Record<string, Message>> = {
  FLOOR_CODE: { key: 'Mã tầng' },
  FLOOR_NAME: { key: 'Tên tầng' },
  FLOOR_ORDER: { key: 'Thứ tự' },
  ROOM_TYPE_CODE: { key: 'Mã hạng phòng' },
  ROOM_TYPE_NAME: { key: 'Tên hạng phòng' },
  STANDARD_ADULT: { key: 'Người lớn tiêu chuẩn' },
  STANDARD_CHILDREN: { key: 'Trẻ em tiêu chuẩn' },
  MAX_ADULT: { key: 'Người lớn tối đa' },
  MAX_CHILDREN: { key: 'Trẻ em tối đa' },
  PRICE_DAY: { key: 'Giá theo ngày' },
  PRICE_FIRST_HOUR: { key: 'Giá giờ đầu' },
  PRICE_EXTRA_HOUR: { key: 'Giá mỗi giờ tiếp theo' },
  PRICE_OVERNIGHT: { key: 'Giá qua đêm' },
  ROOM_CODE: { key: 'Mã phòng' },
  ROOM_NAME: { key: 'Tên phòng' },
  ROOM_ROOM_TYPE: { key: 'Hạng phòng' },
  ROOM_FLOOR: { key: 'Tầng' },
  ITEM_CODE: { key: 'Mã mặt hàng' },
  ITEM_NAME: { key: 'Tên mặt hàng' },
  ITEM_TYPE: { key: 'Loại' },
  ITEM_GROUP: { key: 'Nhóm' },
  ITEM_UNIT: { key: 'Đơn vị tính' },
  ITEM_PRICE: { key: 'Giá bán (VND)' },
  ITEM_VAT: { key: 'Có thuế VAT' },
  ITEM_LOW_THRESHOLD: { key: 'Ngưỡng cảnh báo sắp hết' },
  SUPPLIER_CODE: { key: 'Mã nhà cung cấp' },
  SUPPLIER_NAME: { key: 'Tên nhà cung cấp' },
  SUPPLIER_PHONE: { key: 'Số điện thoại' },
  SUPPLIER_EMAIL: { key: 'Email' },
  SUPPLIER_TAX_CODE: { key: 'Mã số thuế' },
  SUPPLIER_ADDRESS: { key: 'Địa chỉ' },
  SUPPLIER_NOTE: { key: 'Ghi chú' },
};

const unknownSheet: Message = { key: 'Sheet khác' };

/** Never shows a raw key: a sheet this build does not know reads as "Sheet khác". */
export function importSheetTitle(sheet: string): Message {
  return (Object.hasOwn(importSheetTitles, sheet) && importSheetTitles[sheet]) || unknownSheet;
}

/** The title of a column, or null when this build does not know the key. */
export function importColumnTitle(column: string | null | undefined): Message | null {
  return (column && Object.hasOwn(importColumnTitles, column) && importColumnTitles[column]) || null;
}
