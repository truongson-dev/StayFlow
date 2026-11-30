import type { CashGroup, PaymentMethod } from '@repo/entities/cash-book';
import type { DebtKind } from '@repo/entities/debt';
import { markText } from '../../../shared/lib';

/** Vietnamese catalog keys of the finance `CashGroup` codes. */
export const cashGroupLabels: Readonly<Record<CashGroup, string>> = {
  ROOM_PAYMENT: markText('Tiền phòng'),
  SERVICE: markText('Dịch vụ'),
  DEPOSIT: markText('Tiền cọc'),
  OTHER_IN: markText('Thu khác'),
  REFUND: markText('Hoàn tiền'),
  UTILITY: markText('Điện nước'),
  SALARY: markText('Lương'),
  SUPPLIER: markText('Nhà cung cấp'),
  OTHER_OUT: markText('Chi khác'),
};
export const debtKindLabels: Readonly<Record<DebtKind, string>> = {
  AR: markText('Phải thu'),
  AP: markText('Phải trả'),
};

export const paymentMethodLabels: Readonly<Record<PaymentMethod, string>> = {
  CASH: markText('Tiền mặt'),
  CARD: markText('Thẻ'),
  BANK_TRANSFER: markText('Chuyển khoản'),
  EWALLET: markText('Ví điện tử'),
  OTA_COLLECT: markText('OTA thu hộ'),
};
