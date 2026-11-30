import type { StatementDocumentData } from '@di/ui/desktop.web';
import { amountToCollect, folioMoneyLines, type FolioAccount } from '@repo/entities/folio';
import type { Accommodation } from '@repo/entities/property';
import { formatMoney } from '@repo/shared/lib';
import type { Translate } from '@/shared/i18n';
import { formatDate, formatDateTime, paymentMethodLabels } from '@/shared/lib';
import { folioLineView, type FolioRoomLookup } from './folio-view';

/** Formats one account as it stands. Never recomputes its totals. */
export function checkoutBillDocument({
  account,
  accounts,
  accountLabel,
  roomOf,
  property,
  details,
  updatedAt,
  timeZone,
  intl,
  t,
}: {
  account: FolioAccount;
  /** The booking's accounts, to name where moved money went. */
  accounts: readonly FolioAccount[];
  accountLabel: string;
  roomOf: FolioRoomLookup;
  property?: Accommodation;
  details: readonly { label: string; value: string }[];
  updatedAt: number;
  timeZone: string;
  intl: string;
  t: Translate;
}): StatementDocumentData {
  const { folio } = account;
  const money = (amount: number) => formatMoney(amount, intl);
  const charges = folio.charges.filter((charge) => charge.amount !== 0);
  const receipts = folioMoneyLines(folio).filter((line) => line.kind !== 'charge');
  const receiptText = (line: (typeof receipts)[number]) =>
    folioLineView(line, {
      account,
      accountOf: (id) => accounts.find((other) => other.folio.id === id),
      roomOf,
      timeZone,
      intl,
      t,
    }).title;
  return {
    title: t('Bảng kê lưu trú'),
    subtitle: `${t('Chi tiết chi phí và thanh toán')} · VND`,
    issuer: property
      ? {
          name: property.name,
          lines: [property.address, property.hotline, property.email].filter((line): line is string => !!line),
        }
      : undefined,
    status: t(
      folio.balance < 0
        ? 'Cần hoàn lại'
        : amountToCollect(folio) > 0
          ? 'Khách còn phải trả'
          : (folio.pendingCashAmount ?? 0) > 0
            ? 'Khách đã trả đủ, chờ bàn giao'
            : 'Đã quyết toán',
    ),
    metadata: [
      ...details,
      { label: t('Phạm vi bảng kê'), value: accountLabel },
      { label: t('Mã chi phí'), value: folio.id },
      { label: t('Cập nhật lúc'), value: formatDateTime(new Date(updatedAt).toISOString(), intl, timeZone) },
      { label: t('Múi giờ'), value: timeZone },
    ],
    sections: [
      {
        title: t('Chi tiết chi phí'),
        columns: [
          { label: t('Ngày') },
          { label: t('Nội dung') },
          { label: t('SL'), numeric: true },
          { label: t('Đơn giá'), numeric: true },
          { label: t('Thành tiền'), numeric: true },
        ],
        rows: charges.map((charge) => ({
          id: charge.id,
          cells: [
            formatDate(charge.createdAt, intl, timeZone),
            [charge.description, charge.vatPercent === null ? t('Không chịu thuế') : t('VAT {0}%', charge.vatPercent)]
              .filter(Boolean)
              .join('\n'),
            new Intl.NumberFormat(intl).format(charge.quantity),
            money(charge.unitAmount),
            money(charge.amount),
          ],
        })),
        emptyMessage: t('Chưa có khoản thu.'),
        note: t('Đơn giá và thành tiền chưa gồm VAT.'),
      },
      {
        title: t('Lịch sử thanh toán'),
        columns: [
          { label: t('Thời gian') },
          { label: t('Giao dịch') },
          { label: t('Phương thức') },
          { label: t('Số tiền'), numeric: true },
        ],
        rows: receipts.map((line) => ({
          id: line.id,
          cells: [
            formatDateTime(line.at, intl, timeZone),
            receiptText(line),
            line.kind === 'payment' ? t(paymentMethodLabels[line.payment.method] ?? line.payment.method) : '—',
            money(line.amount),
          ],
        })),
        emptyMessage: t('Chưa có thanh toán.'),
      },
    ],
    totals: [
      { label: t('Tổng trước VAT'), value: money(folio.subtotal) },
      { label: t('Thuế VAT'), value: money(folio.vat) },
      { label: t('Tổng cộng'), value: money(folio.total), emphasis: true },
      { label: t('Đã ghi nhận thanh toán'), value: money(folio.paid) },
      ...((folio.pendingCashAmount ?? 0) > 0
        ? [{ label: t('Khách đã trả cho buồng phòng (chờ bàn giao)'), value: money(folio.pendingCashAmount ?? 0) }]
        : []),
    ],
    balance: {
      label: t(folio.balance < 0 ? 'Cần hoàn lại' : 'Khách còn phải trả'),
      value: money(folio.balance < 0 ? -folio.balance : amountToCollect(folio)),
    },
    footer: [
      account.rooms.length > 1 ? t('Bảng kê này gồm chi phí của nhiều phòng.') : '',
      t('Bảng kê chi phí, không phải hóa đơn điện tử. In bảng kê không ghi nhận thanh toán.'),
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
