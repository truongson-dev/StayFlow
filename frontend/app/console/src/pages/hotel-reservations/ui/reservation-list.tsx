import { ConsoleDataView as DataView } from '@/shared/ui';
import { Button, StatusPill, Text, YStack } from '@di/ui';

import { Pagination, usePagination } from '@di/ui/desktop.web';
import { managedReservationGuestLabel, type ManagedReservation } from '@repo/entities/reservation';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import styles from './hotel-reservations.module.css';

export interface ReservationListProps {
  rows: readonly ManagedReservation[];
  timeZone: string;
  can: (permission: string) => boolean;
  filtered: boolean;
  history: boolean;
  onOpen: (id: string) => void;
}

/** The page selects stays; this view owns only table presentation and local pagination. */
export function ReservationList({ rows, timeZone, can, filtered, history, onOpen }: ReservationListProps) {
  const { t, message, intl } = useConsoleText();
  const paging = usePagination(rows);
  const namesReadable = can('guest.identity.read');
  const guest = (stay: ManagedReservation) => {
    const label = managedReservationGuestLabel(stay, namesReadable);
    return label.name ?? message(label.missing);
  };
  return (
    <div className={styles.list}>
      <DataView
        kind="list"
        table={{
          rows: paging.rows,
          label: t('Danh sách lưu trú'),
          rowKey: (stay: ManagedReservation) => stay.id,
          columns: [
            {
              key: 'room',
              title: t('Phòng'),
              render: (stay: ManagedReservation) => (
                <Button
                  intent="ghost"
                  compactAction
                  justifyContent="flex-start"
                  paddingHorizontal={0}
                  onPress={() => onOpen(stay.id)}
                >
                  {stay.roomCode}
                </Button>
              ),
            },
            {
              key: 'guest',
              title: t('Người lưu trú'),
              render: (stay: ManagedReservation) => (
                <YStack>
                  <Text fontWeight="600">{guest(stay)}</Text>
                  <Text fontSize={12} color="$muted">
                    {stay.code}
                  </Text>
                </YStack>
              ),
            },
            {
              key: 'arrival',
              title: t('Nhận phòng'),
              render: (stay: ManagedReservation) => formatDateTime(stay.checkIn, intl, timeZone),
            },
            {
              key: 'departure',
              title: t(history ? 'Đã trả phòng lúc' : 'Trả phòng dự kiến'),
              render: (stay: ManagedReservation) => formatDateTime(stay.checkedOutAt ?? stay.checkOut, intl, timeZone),
            },
            ...(can('billing.folio.read')
              ? [
                  {
                    key: 'amount',
                    title: t('Tiền phòng'),
                    align: 'right' as const,
                    render: (stay: ManagedReservation) => (stay.price ? formatMoney(stay.price.roomTotal, intl) : '—'),
                  },
                ]
              : []),
            {
              key: 'status',
              title: t('Trạng thái'),
              render: (stay: ManagedReservation) => (
                <StatusPill tone={stay.overdue ? 'danger' : stay.status === 'IN_HOUSE' ? 'info' : 'neutral'}>
                  {t(stay.overdue ? 'Quá hạn' : stay.status === 'IN_HOUSE' ? 'Đang ở' : 'Đã trả phòng')}
                </StatusPill>
              ),
            },
          ],
          emptyMessage: t(
            filtered
              ? 'Không có lượt lưu trú phù hợp bộ lọc.'
              : history
                ? 'Chưa có lượt lưu trú đã trả phòng.'
                : 'Chưa có khách đang lưu trú.',
          ),
        }}
      />
      <Pagination
        page={paging.page}
        size={paging.size}
        total={paging.total}
        onPage={paging.setPage}
        label={t('{0} lượt lưu trú', rows.length)}
      />
    </div>
  );
}
