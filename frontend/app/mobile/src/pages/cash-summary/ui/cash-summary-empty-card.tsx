import { Clipboard, Wallet } from '@di/ui';
import type { DebtKind } from '@repo/entities/debt';
import { markText, useMobileText } from '../../../shared/lib';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';

const debtTitles = {
  all: {
    empty: markText('Không còn khoản công nợ nào.'),
    overdue: markText('Không có công nợ quá hạn.'),
    search: markText('Không tìm thấy công nợ phù hợp.'),
  },
  AR: {
    empty: markText('Không còn khoản phải thu nào.'),
    overdue: markText('Không có khoản phải thu quá hạn.'),
    search: markText('Không tìm thấy khoản phải thu phù hợp.'),
  },
  AP: {
    empty: markText('Không còn khoản phải trả nào.'),
    overdue: markText('Không có khoản phải trả quá hạn.'),
    search: markText('Không tìm thấy khoản phải trả phù hợp.'),
  },
} as const;

/** One empty-state card for cash and debt lists, with copy matching the active filters. */
export function CashSummaryEmptyCard({
  tab,
  kind = 'all',
  search = '',
  overdue = false,
}: {
  tab: 'cash' | 'debts';
  kind?: 'all' | DebtKind;
  search?: string;
  overdue?: boolean;
}) {
  const { t } = useMobileText();
  const searching = search.trim().length > 0;
  const title =
    tab === 'cash'
      ? t('Ngày này chưa có khoản thu chi nào.')
      : t(debtTitles[kind][searching ? 'search' : overdue ? 'overdue' : 'empty']);
  const hint =
    tab === 'cash'
      ? t('Các khoản thu, chi sẽ hiển thị tại đây khi được ghi nhận trong ngày kế toán này.')
      : searching
        ? overdue
          ? t('Thử từ khóa khác hoặc tắt Quá hạn để mở rộng kết quả.')
          : kind !== 'all'
            ? t('Thử từ khóa khác hoặc chọn Tất cả để mở rộng kết quả.')
            : t('Thử tên khách, nhà cung cấp hoặc mã công nợ khác.')
        : overdue
          ? t('Tắt Quá hạn để xem các khoản công nợ chưa tất toán.')
          : kind !== 'all'
            ? t('Chọn Tất cả để xem các khoản công nợ khác.')
            : t('Các khoản phải thu và phải trả chưa tất toán sẽ hiển thị tại đây.');
  const Icon = tab === 'cash' ? Wallet : Clipboard;
  return <MobileEmptyCard title={title} hint={hint} icon={<Icon size={22} color="$actionTextThemed" />} />;
}
