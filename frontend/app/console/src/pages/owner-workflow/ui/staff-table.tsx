import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { Button, ChevronRight, Input, Search, Text, XStack } from '@di/ui';
import { SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { useState, type ReactNode } from 'react';
import { useConsoleText } from '@/shared/i18n';
import type { StaffPerformanceItem } from '@repo/entities/process-map';
import { initialsOf, roleOf, roleOptions, staffSummary } from '../model/staff-performance-view';
import { durationText } from '../model/duration-text';
import { percentText } from '../model/percent-text';
import styles from './staff-performance.module.css';
import { StaffSummaryCards } from './staff-summary';

type SortKey = 'load' | 'name' | 'done';

const SORT_LABEL: Record<SortKey, string> = {
  load: 'Công suất nhiều nhất trước',
  name: 'Tên A-Z',
  done: 'Nhiều việc đã xong nhất trước',
};

/** A capacity bar; without a reading it stays empty and reads "—". */
const Meter = ({ percent }: { percent: number | null }) => (
  <span className={styles.meter}>
    <span className={styles.bar} aria-hidden="true">
      <i style={{ width: `${percent ?? 0}%` }} />
    </span>
    <span className={styles.percent}>{percentText(percent)}</span>
  </span>
);

/** Staff at a glance: the headline figures, a search with its filters and one table; picking a person opens `drawer`. */
export function StaffTable({
  people,
  windowLabel,
  onSelect,
  drawer,
}: {
  people: StaffPerformanceItem[];
  windowLabel: string;
  onSelect: (id: string) => void;
  drawer: ReactNode;
}) {
  const { t } = useConsoleText();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [sort, setSort] = useState<SortKey>('load');
  const needle = search.trim().toLocaleLowerCase('vi');
  const filtering = !!needle || role !== 'all';
  const rows = people
    .filter(
      (person) =>
        (role === 'all' || person.roleCodes.includes(role)) &&
        `${person.name} ${roleOf(person, t)}`.toLocaleLowerCase('vi').includes(needle),
    )
    .sort(
      (a, b) =>
        (sort === 'name' ? 0 : sort === 'done' ? b.completedCount - a.completedCount : 0) ||
        (sort === 'load'
          ? b.currentLoadPercent - a.currentLoadPercent || (b.averageLoadPercent ?? -1) - (a.averageLoadPercent ?? -1)
          : 0) ||
        a.name.localeCompare(b.name, 'vi'),
    );
  return (
    <div className={styles.root}>
      <StaffSummaryCards summary={staffSummary(people)} windowLabel={windowLabel} />
      <section className={surface.list} aria-label={t('Công suất của nhân viên')}>
        <div data-console-toolbar="true" className={surface.toolbar}>
          <div data-console-toolbar="true" className={surface.toolbarRow}>
            <div className={surface.searchGroup}>
              <label className={`${surface.search} ${surface.searchWide}`}>
                <Search size={16} color="$muted" />
                <Input
                  appearance="embedded"
                  aria-label={t('Tìm nhân viên')}
                  placeholder={t('Tìm nhân viên…')}
                  value={search}
                  onChangeText={setSearch}
                />
              </label>
              <SearchFilters
                label={t('Lọc')}
                closeLabel={t('Đóng')}
                count={(role !== 'all' ? 1 : 0) + (sort !== 'load' ? 1 : 0)}
              >
                <div className={surface.filter}>
                  <SelectField
                    appearance="popover"
                    accessibilityLabel={t('Lọc theo vai trò')}
                    value={role}
                    onValueChange={setRole}
                    options={[{ value: 'all', label: t('Tất cả vai trò') }, ...roleOptions(people, t)]}
                  />
                </div>
                <div className={surface.filter}>
                  <SelectField
                    appearance="popover"
                    accessibilityLabel={t('Sắp xếp')}
                    value={sort}
                    onValueChange={(value) => setSort(value as SortKey)}
                    options={(Object.keys(SORT_LABEL) as SortKey[]).map((key) => ({
                      value: key,
                      label: t(SORT_LABEL[key]),
                    }))}
                  />
                </div>
              </SearchFilters>
            </div>
          </div>
        </div>
        <div className={surface.tableFlat}>
          <DataTable
            fit
            appearance="flat"
            filtered={filtering}
            emptyMessage={t('Chưa có nhân viên nào.')}
            label={t(
              'Bảng nhân viên: tên, vai trò, việc đang làm, thời gian mỗi việc, công suất trung bình, việc đã xong',
            )}
            rows={rows}
            rowKey={(person) => person.id}
            columns={[
              {
                key: 'name',
                title: t('Nhân viên'),
                width: 220,
                render: (person) => (
                  <XStack gap={10} alignItems="center">
                    <i className={styles.avatar}>{initialsOf(person.name)}</i>
                    <Button intent="link" justifyContent="flex-start" onPress={() => onSelect(person.id)}>
                      {person.name}
                    </Button>
                  </XStack>
                ),
              },
              { key: 'role', title: t('Vai trò'), width: 150, render: (person) => <Text>{roleOf(person, t)}</Text> },
              {
                key: 'holding',
                title: t('Việc đang làm'),
                width: 90,
                render: (person) => <Text>{t('{0} việc', person.openCount)}</Text>,
              },
              {
                key: 'pace',
                title: t('Thời gian trung bình mỗi việc'),
                width: 130,
                render: (person) => <Text>{durationText(person.meanSeconds, t)}</Text>,
              },
              {
                key: 'average',
                title: t('Công suất trung bình'),
                width: 180,
                render: (person) => <Meter percent={person.averageLoadPercent} />,
              },
              {
                key: 'done',
                title: t('Việc đã xong'),
                width: 100,
                render: (person) => <Text>{person.completedCount}</Text>,
              },
              {
                key: 'open',
                title: '',
                width: 56,
                render: (person) => (
                  <Button
                    intent="link"
                    accessibilityLabel={t('Xem chi tiết {0}', person.name)}
                    onPress={() => onSelect(person.id)}
                  >
                    <ChevronRight size={18} />
                  </Button>
                ),
              },
            ]}
          />
        </div>
      </section>
      {drawer}
    </div>
  );
}
