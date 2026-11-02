import { balanceHoldTarget, inHouseHoldTarget, type PmsHolds, type PmsHoldTarget } from '@repo/entities/pms';
import { formatBusinessDate, formatMoney } from '@repo/shared/lib';
import type { Translate } from '@/shared/i18n';

export interface PmsHoldRow {
  key: string;
  text: string;
  /** What "Mở" goes to; null when the item has no screen of its own to open. */
  target: PmsHoldTarget | null;
}
export interface PmsHoldGroup {
  key: 'in-house' | 'awaiting' | 'deposit' | 'balance' | 'debt' | 'cash-shift';
  title: string;
  rows: PmsHoldRow[];
}

/**
 * The blocking items of a native hotel as the Owner reads them: one group per kind, one row per real item, in the
 * order the switch checks them. A kind with nothing to settle gives no group. Copy follows the active language.
 */
export function pmsHoldGroups(holds: PmsHolds, { t, intl }: { t: Translate; intl: string }): PmsHoldGroup[] {
  const money = (amount: number) => formatMoney(amount, intl);
  const groups: PmsHoldGroup[] = [
    {
      key: 'in-house',
      title: t('Khách đang ở'),
      rows: holds.inHouse.map((hold) => ({
        key: hold.reservationId,
        // A walk-in stay has no booking code, so its own stay code is the only reference to show.
        text: [
          t('Phòng {0}', hold.rooms.join(', ')),
          hold.bookingCode ?? t('Khách vãng lai'),
          hold.bookingCode ? null : hold.stayCode,
        ]
          .filter(Boolean)
          .join(' · '),
        target: inHouseHoldTarget(hold),
      })),
    },
    {
      key: 'awaiting',
      title: t('Đặt phòng chưa đến'),
      rows: holds.awaitingBookings.map((hold) => ({
        key: hold.bookingId,
        text: t('{0} · cần hủy hoặc nhận phòng', hold.bookingCode),
        target: { kind: 'booking', id: hold.bookingId },
      })),
    },
    {
      key: 'deposit',
      title: t('Tiền cọc đã thu'),
      rows: holds.deposits.map((hold) => ({
        key: hold.bookingId,
        text: t('{0} · đã cọc {1}', hold.bookingCode, money(hold.paid)),
        target: { kind: 'booking', id: hold.bookingId },
      })),
    },
    {
      key: 'balance',
      title: t('Tiền còn dư hoặc còn thiếu'),
      rows: holds.balances.map((hold) => {
        const reference = hold.bookingCode ?? hold.stayCode ?? t('Chi phí không gắn đặt phòng');
        return {
          key: hold.folioId,
          text:
            hold.balance > 0
              ? t('{0} · còn thiếu {1}', reference, money(hold.balance))
              : t('{0} · còn dư {1}', reference, money(-hold.balance)),
          target: balanceHoldTarget(hold),
        };
      }),
    },
    {
      key: 'debt',
      title: t('Công nợ chưa tất toán'),
      rows: holds.debts.map((hold) => ({
        key: hold.debtId,
        text:
          hold.kind === 'AR'
            ? t('{0} · phải thu {1}', hold.partyName, money(hold.remaining))
            : t('{0} · phải trả {1}', hold.partyName, money(hold.remaining)),
        target: { kind: 'debt', id: hold.debtId },
      })),
    },
    {
      key: 'cash-shift',
      title: t('Ca thu ngân đang mở'),
      rows: holds.openCashShift
        ? [
            {
              key: holds.openCashShift.shiftId,
              text: t(
                'Ca {0}, ngày {1}',
                holds.openCashShift.sequence,
                formatBusinessDate(holds.openCashShift.businessDate, intl, false),
              ),
              target: { kind: 'cash-shift', id: holds.openCashShift.shiftId },
            },
          ]
        : [],
    },
  ];
  return groups.filter((group) => group.rows.length > 0);
}
