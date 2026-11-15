import { Clipboard, Clock, History, Inbox } from '@di/ui';
import { useMobileText } from '../../../shared/lib';
import { MobileEmptyCard } from '../../../widgets/mobile-empty-card';

/** Task-list copy follows the visible tab, calendar date and active search/floor filters. */
export function TaskListEmptyCard({
  view,
  search,
  floorFiltered,
  waitingCount,
  isToday,
}: {
  view: 'waiting' | 'active' | 'completed' | 'history';
  search: string;
  floorFiltered: boolean;
  waitingCount: number | undefined;
  isToday: boolean;
}) {
  const { t } = useMobileText();
  const searching = search.trim().length > 0;
  const filtered = searching || floorFiltered;
  const title =
    view === 'history'
      ? t('Chưa có lịch sử công việc trong ngày này.')
      : view === 'completed'
        ? t('Chưa có việc hoàn thành trong ngày này.')
        : view === 'active'
          ? filtered
            ? t('Không có công việc đang xử lý phù hợp.')
            : t('Bạn chưa có công việc đang xử lý.')
          : filtered
            ? t('Không có công việc chờ nhận phù hợp.')
            : t('Chưa có công việc chờ nhận.');
  let hint: string;
  if (view === 'history') {
    hint = t('Chọn ngày khác để xem công việc đã hoàn thành hoặc đã hủy.');
  } else if (view === 'completed' && !isToday) {
    hint = t('Chọn ngày khác để xem công việc bạn đã hoàn thành.');
  } else if ((view === 'waiting' || view === 'active') && filtered) {
    hint = searching
      ? floorFiltered
        ? t('Thử từ khóa khác hoặc chọn Tất cả tầng để mở rộng kết quả.')
        : t('Thử từ khóa khác hoặc xóa tìm kiếm để xem lại danh sách.')
      : t('Chọn Tất cả tầng để xem công việc ở các tầng khác.');
  } else if (view !== 'waiting' && waitingCount !== undefined && waitingCount > 0) {
    hint = t('Chuyển sang tab “Chờ nhận” để xem {0} việc mới.', waitingCount);
  } else if (view === 'active') {
    hint = t('Công việc bạn nhận sẽ hiển thị tại đây để tiếp tục xử lý.');
  } else if (view === 'completed') {
    hint = t('Công việc bạn hoàn thành trong ngày sẽ hiển thị tại đây.');
  } else {
    hint = t('Công việc mới phù hợp sẽ xuất hiện tại đây.');
  }
  const Icon = view === 'history' ? History : view === 'completed' ? Clipboard : view === 'active' ? Clock : Inbox;
  return <MobileEmptyCard title={title} hint={hint} icon={<Icon size={22} color="$actionTextThemed" />} />;
}
