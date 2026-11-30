import { Bed, Users, CheckCircle, Brush, DonutChart, TrendChart } from '@di/ui';
import { ChartCard, StatCard, type StatTone } from '@di/ui/desktop.web';
import type { Room, RoomStatus } from '@repo/entities/property';
import type { KpiDay } from '@repo/entities/report';
import { roomStatusColor, roomStatusLabel, roomStatusTone } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { occupancyTrend } from '../lib/occupancy-trend';
import styles from './room-overview.module.css';

const kpiIcons = {
  OCCUPIED: <Users size={22} />,
  READY: <CheckCircle size={22} />,
  DIRTY: <Brush size={22} />,
} as const;
const kpiCodes = ['OCCUPIED', 'READY', 'DIRTY'] as const;

/**
 * Room dashboard summary derived from the loaded room and status catalogs. The trend card shows the last 7 business
 * days of the reporting dashboard (`kpi.days`): rooms sold overnight against the rest of the sellable rooms; it shows
 * its empty state while those days load or when there are none.
 */
export function RoomOverview({
  rooms,
  statuses,
  days = [],
}: {
  rooms: readonly Room[];
  statuses: readonly RoomStatus[];
  days?: readonly KpiDay[];
}) {
  const { t, intl } = useConsoleText();
  const trend = occupancyTrend(days, intl);
  const active = rooms.filter((room) => room.isActive);
  const inactive = rooms.length - active.length;
  const countByStatus = new Map<string, number>();
  for (const room of active) {
    countByStatus.set(room.roomStatusId, (countByStatus.get(room.roomStatusId) ?? 0) + 1);
  }
  const countByCode = (code: string) =>
    statuses
      .filter((status) => status.code === code)
      .reduce((sum, status) => sum + (countByStatus.get(status.id) ?? 0), 0);
  const slices = [...statuses]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter(
      (status) =>
        (countByStatus.get(status.id) ?? 0) > 0 || kpiCodes.includes(status.code as (typeof kpiCodes)[number]),
    )
    .map((status) => ({
      key: status.id,
      label: roomStatusLabel(status.code, status.name, t),
      value: countByStatus.get(status.id) ?? 0,
      color: roomStatusColor(status.code),
    }));
  const kpiHint = (code: string) => {
    const known = statuses.some((status) => status.code === code);
    if (!known) return t('Chưa có trạng thái này trong danh mục');
    return active.length
      ? t('{0}% số phòng đang hoạt động', Math.round((countByCode(code) / active.length) * 100))
      : t('Chưa có phòng');
  };
  return (
    <div className={styles.overview}>
      <div className={styles.kpis}>
        <StatCard
          index={0}
          tone="info"
          icon={<Bed size={22} />}
          label={t('Tổng số phòng')}
          value={active.length}
          hint={inactive ? t('{0} phòng ngừng sử dụng', inactive) : t('Tất cả phòng đang hoạt động')}
        />
        {kpiCodes.map((code, index) => (
          <StatCard
            key={code}
            index={index + 1}
            tone={roomStatusTone(code) as StatTone}
            icon={kpiIcons[code]}
            label={roomStatusLabel(code, code, t)}
            value={countByCode(code)}
            hint={kpiHint(code)}
          />
        ))}
      </div>
      <ChartCard title={t('Phân bố trạng thái phòng')} meta={t('Tất cả tầng')}>
        <DonutChart
          slices={slices}
          total={active.length}
          totalLabel={t('phòng')}
          emptyLabel={t('Chưa có phòng để thống kê')}
        />
      </ChartCard>
      <ChartCard title={t('Xu hướng sử dụng phòng')} meta={t('7 ngày qua')}>
        <TrendChart
          label={t('Xu hướng sử dụng phòng')}
          series={[
            { key: 'occupied', label: t('Đang có khách'), color: '$primary' },
            { key: 'vacant', label: t('Phòng trống'), color: '$desktopChartSurface' },
          ]}
          points={trend}
          emptyTitle={t('Chưa có dữ liệu lịch sử')}
          emptyMessage={t('Dữ liệu sẽ xuất hiện sau khi hệ thống ghi nhận hoạt động sử dụng phòng theo ngày.')}
        />
      </ChartCard>
    </div>
  );
}
