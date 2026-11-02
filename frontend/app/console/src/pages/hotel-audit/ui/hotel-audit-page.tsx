import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, DateRangePicker, Input, Search, Text } from '@di/ui';
import { SelectPopover } from '@di/ui/select-popover.web';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { auditCatalogQueryOptions, type AuditFilters } from '@repo/entities/audit';
import type { HttpClient } from '@repo/shared/api';
import { addDays, zonedDayStart, formatZonedDateTime } from '@repo/shared/lib';
import { useHotelToday } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { auditSearchActions } from '../model/audit-search';
import { actorLabels } from '../model/audit-copy';
import { AuditFilterTree } from './audit-filter-tree';
import { AuditTimeline } from './audit-timeline';
import { AuditLoadError } from './audit-load-error';
import styles from './hotel-audit.module.css';

export type AuditPageDependencies = {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
};
export function HotelAuditPage(props: AuditPageDependencies & { can: (permission: string) => boolean }) {
  const { t } = useConsoleText();
  // Keep unauthorized callers out of both queries and page state.
  if (!props.can('audit.event.read')) return <Text>{t('Bạn không có quyền xem lịch sử hoạt động.')}</Text>;
  return <AuditWorkspace key={`${props.sessionScope}:${props.accommodationId}`} {...props} />;
}
function AuditWorkspace(props: AuditPageDependencies) {
  const { client, sessionScope, accommodationId, timeZone } = props;
  const { t, intl } = useConsoleText();
  const today = useHotelToday(timeZone);
  const [range, setRange] = useState({ start: addDays(today, -6), end: today });
  const [actions, setActions] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [actorType, setActorType] = useState('');
  const [actorKey, setActorKey] = useState('');
  const [roomId, setRoomId] = useState('');
  const catalog = useQuery(auditCatalogQueryOptions(client, sessionScope, accommodationId));
  const filters: AuditFilters = {
    from: zonedDayStart(range.start, timeZone),
    to: zonedDayStart(addDays(range.end, 1), timeZone),
    actions: actions.length ? actions : undefined,
    search: search || undefined,
    searchActions: auditSearchActions(search, catalog.data?.actions ?? [], t),
    actorType: actorKey ? actorKey.split(':')[0] : actorType || undefined,
    actorId: actorKey ? actorKey.slice(actorKey.indexOf(':') + 1) : undefined,
    entityType: roomId ? 'room' : undefined,
    entityId: roomId || undefined,
  };
  const tree = <AuditFilterTree actions={catalog.data?.actions ?? []} selected={actions} onChange={setActions} />;
  return (
    <div className={styles.workspace}>
      <div className={styles.layout}>
        <main className={styles.main}>
          <section className={`${surface.card} ${styles.logPanel}`} aria-label={t('Lịch sử hoạt động')}>
            <div data-console-toolbar="true" className={surface.toolbar}>
              <div data-console-toolbar="true" className={styles.toolbarPrimary}>
                <div className={surface.searchGroup}>
                  <form
                    className={`${surface.search} ${styles.searchBox}`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      setSearch(draft.trim());
                    }}
                  >
                    <Search size={16} color="$muted" />
                    <Input
                      appearance="embedded"
                      aria-label={t('Tìm trong lịch sử')}
                      placeholder={t('Tìm hoạt động, mã đặt phòng, công việc…')}
                      value={draft}
                      onChangeText={setDraft}
                    />
                    <Button intent="ghost" onPress={() => setSearch(draft.trim())}>
                      {t('Tìm')}
                    </Button>
                  </form>
                  <SearchFilters
                    label={t('Bộ lọc hoạt động')}
                    closeLabel={t('Đóng')}
                    count={
                      actions.length + Number(Boolean(actorType)) + Number(Boolean(actorKey)) + Number(Boolean(roomId))
                    }
                  >
                    <div className={styles.dateFilter}>
                      <DateRangePicker label={t('Khoảng ngày')} value={range} onValueChange={setRange} />
                    </div>
                    <div className={styles.sourceFilter}>
                      <SelectPopover
                        searchable={false}
                        accessibilityLabel={t('Nguồn thực hiện')}
                        value={actorType}
                        onValueChange={(value) => {
                          setActorType(value);
                          setActorKey('');
                        }}
                        options={[
                          { value: '', label: t('Tất cả nguồn thực hiện') },
                          ...Object.entries(actorLabels).map(([value, label]) => ({ value, label: t(label) })),
                        ]}
                      />
                    </div>
                    <div className={styles.actorFilter}>
                      <SelectPopover
                        searchable
                        accessibilityLabel={t('Người thực hiện')}
                        value={actorKey}
                        onValueChange={setActorKey}
                        options={[
                          { value: '', label: t('Tất cả người thực hiện') },
                          ...(catalog.data?.actors ?? [])
                            .filter((actor) => actor.actorId !== null && (!actorType || actor.actorType === actorType))
                            .map((actor) => ({
                              value: `${actor.actorType}:${actor.actorId}`,
                              label: actor.actorName ?? t(actorLabels[actor.actorType] ?? 'Người thực hiện'),
                            })),
                        ]}
                      />
                    </div>
                    <div className={styles.roomFilter}>
                      <SelectPopover
                        searchable
                        accessibilityLabel={t('Phòng')}
                        value={roomId}
                        onValueChange={setRoomId}
                        options={[
                          { value: '', label: t('Tất cả phòng') },
                          ...(catalog.data?.rooms ?? [])
                            .filter((room) => room.entityLabel)
                            .map((room) => ({
                              value: room.entityId,
                              label: room.entityLabel!,
                            })),
                        ]}
                      />
                    </div>

                    {catalog.isError ? (
                      <AuditLoadError
                        error={catalog.error}
                        label="Chưa tải được bộ lọc hoạt động."
                        onRetry={() => void catalog.refetch()}
                      />
                    ) : catalog.isPending ? (
                      <Text muted>{t('Đang tải…')}</Text>
                    ) : (
                      tree
                    )}
                  </SearchFilters>
                </div>
              </div>

              {(actions.length > 0 || search || actorType || actorKey || roomId) && (
                <div className={styles.activeFilters}>
                  <Text muted>{t('Đang áp dụng bộ lọc')}</Text>
                  <Button
                    intent="ghost"
                    onPress={() => {
                      setActions([]);
                      setSearch('');
                      setDraft('');
                      setActorType('');
                      setActorKey('');
                      setRoomId('');
                    }}
                  >
                    {t('Xóa bộ lọc')}
                  </Button>
                </div>
              )}
            </div>
            <AuditTimeline {...props} filters={filters} />
          </section>
          {catalog.data?.rooms.some((room) => !room.entityLabel) && (
            <Text muted>
              {t(
                'Một số phòng trong lịch sử chưa có tên lưu kèm. Các hoạt động này vẫn xuất hiện khi chọn tất cả phòng.',
              )}
            </Text>
          )}
          {(catalog.data?.actorsTruncated || catalog.data?.roomsTruncated) && (
            <Text muted>
              {t('Danh sách người thực hiện hoặc phòng đã được giới hạn. Dùng tìm mã tham chiếu để tra cứu thêm.')}
            </Text>
          )}
          {catalog.data?.firstRecordedAt && (
            <Text muted fontSize={12}>
              {t('Hoạt động sớm nhất được lưu')} {formatZonedDateTime(catalog.data.firstRecordedAt, intl, timeZone)}
            </Text>
          )}
        </main>
      </div>
    </div>
  );
}
