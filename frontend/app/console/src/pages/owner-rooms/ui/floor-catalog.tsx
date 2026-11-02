import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { usePagination, surfaceStyles as surface, Pagination } from '@di/ui/desktop.web';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Text, YStack, XStack, Input, StatusPill, Search, Plus, Layers } from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import type { Room, Floor } from '@repo/entities/property';
import { createConfigureFloor } from '@repo/features/configure-floor';
import { FloorEditor } from '@/widgets/floor-editor';
import { ConfirmationDialog } from '@/shared/ui';
import { useConsoleText } from '@/shared/i18n';
import { statusTone, requestError } from '@/shared/lib';
import { nextFloorSortOrder } from '../model/next-floor-sort-order';
import { useCatalogCrud } from '../model/use-catalog-crud';
import styles from './owner-rooms.module.css';

/** Floor catalog of the selected hotel: list, create, edit and confirmed deactivation. */
export function FloorCatalog({
  client,
  sessionScope,
  accommodationId,
  getScope,
  floors,
  rooms,
  can,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
  floors: readonly Floor[];
  rooms: readonly Room[];
  can: (permission: string) => boolean;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const canCreate = can('property.floor.create');
  const canUpdate = can('property.floor.update');
  const canDelete = can('property.floor.delete');
  const feature = useMemo(
    () => createConfigureFloor({ client, queryClient, sessionScope, accommodationId, getScope }),
    [client, queryClient, sessionScope, accommodationId, getScope],
  );
  const crud = useCatalogCrud(feature);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase('vi');
  // Only rooms in use block a deactivation (backend CatalogIntegrity.requireUnused).
  const roomCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const room of rooms) if (room.isActive) counts.set(room.floorId, (counts.get(room.floorId) ?? 0) + 1);
    return counts;
  }, [rooms]);
  const visible = useMemo(
    () =>
      [...floors]
        .sort(
          (a, b) =>
            Number(b.isActive) - Number(a.isActive) ||
            a.sortOrder - b.sortOrder ||
            a.name.localeCompare(b.name, 'vi', { numeric: true }),
        )
        .filter((floor) => !needle || `${floor.code} ${floor.name}`.toLocaleLowerCase('vi').includes(needle)),
    [floors, needle],
  );
  const paging = usePagination(visible);
  const inUse = crud.deleting ? (roomCount.get(crud.deleting.id) ?? 0) : 0;
  return (
    <section className={surface.list} aria-label={t('Tầng')}>
      <div data-console-toolbar="true" className={surface.toolbar}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <label className={`${surface.search} ${surface.searchGrow}`}>
            <Search size={16} color="$muted" />
            <Input
              appearance="embedded"
              aria-label={t('Tìm tầng')}
              placeholder={t('Tìm theo mã hoặc tên tầng…')}
              value={search}
              onChangeText={setSearch}
            />
          </label>
          {canCreate && (
            <Button className={styles.add} onPress={() => crud.openEditor(null)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Thêm tầng')}
            </Button>
          )}
        </div>
      </div>
      {floors.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <Layers size={26} />
          </span>
          <Text fontWeight="700" fontSize={16}>
            {t('Chưa có tầng nào')}
          </Text>
          <Text muted textAlign="center">
            {t(
              'Tầng giúp nhân viên tìm phòng và nhận việc theo khu vực. Bạn cần ít nhất một tầng trước khi thêm phòng.',
            )}
          </Text>
          {canCreate && (
            <Button onPress={() => crud.openEditor(null)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Thêm tầng đầu tiên')}
            </Button>
          )}
        </div>
      ) : (
        <div className={surface.tableFlat}>
          <div className={styles.table}>
            <DataTable
              fit
              appearance="flat"
              label={t('Tầng, Thứ tự hiển thị, Số phòng, Sử dụng, Thao tác')}
              rows={paging.rows}
              rowKey={(floor) => floor.id}
              columns={[
                {
                  key: 'name',
                  title: t('Tầng'),
                  width: 220,
                  render: (floor) => (
                    <YStack gap={2} minWidth={0}>
                      <Text fontWeight="600" fontSize={15} numberOfLines={1}>
                        {floor.name}
                      </Text>
                      <Text muted fontSize={12} numberOfLines={1}>
                        {floor.code}
                      </Text>
                    </YStack>
                  ),
                },
                {
                  key: 'order',
                  title: t('Thứ tự hiển thị'),
                  width: 170,
                  render: (floor) => <span className={styles.order}>{floor.sortOrder}</span>,
                },
                {
                  key: 'rooms',
                  title: t('Số phòng'),
                  width: 110,
                  render: (floor) => <Text fontWeight="600">{roomCount.get(floor.id) ?? 0}</Text>,
                },
                {
                  key: 'usage',
                  title: t('Sử dụng'),
                  width: 160,
                  render: (floor) => {
                    return (
                      <StatusPill compact tone={statusTone(floor.isActive)}>
                        {floor.isActive ? t('Đang sử dụng') : t('Ngừng sử dụng')}
                      </StatusPill>
                    );
                  },
                },
                {
                  key: 'actions',
                  title: t('Thao tác'),
                  width: 90,
                  align: 'right',
                  render: (floor) =>
                    floor.isActive && (canUpdate || canDelete) ? (
                      <XStack justifyContent="flex-end">
                        <CardActionsMenu
                          label={t('Tùy chọn tầng {0}', floor.name)}
                          width={208}
                          options={[
                            ...(canUpdate
                              ? [{ label: t('Chỉnh sửa tầng'), onSelect: () => crud.openEditor(floor) }]
                              : []),
                            ...(canDelete
                              ? [
                                  {
                                    label: t('Ngừng sử dụng'),
                                    destructive: true,
                                    separatorBefore: true,
                                    onSelect: () => crud.openDelete(floor),
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </XStack>
                    ) : null,
                },
              ]}
            />
          </div>
        </div>
      )}
      {floors.length > 0 && (
        <div data-console-toolbar="true" className={surface.footer}>
          <span>
            {needle
              ? t('{0} kết quả trong tổng số {1} tầng', visible.length, floors.length)
              : t('Hiển thị {0} tầng', floors.length)}
          </span>
          <Pagination
            page={paging.page}
            total={paging.total}
            size={paging.size}
            onPage={paging.setPage}
            label={t('Phân trang tầng')}
          />
        </div>
      )}
      {crud.editing !== undefined && (crud.editing ? canUpdate : canCreate) && (
        <FloorEditor
          key={crud.editing?.id ?? 'new'}
          floor={crud.editing}
          takenCodes={floors.filter((floor) => floor.id !== crud.editing?.id).map((floor) => floor.code)}
          nextSortOrder={nextFloorSortOrder(floors)}
          busy={crud.busy}
          error={crud.saveError ? message(requestError(crud.saveError)) : undefined}
          onClose={crud.close}
          onSave={crud.save}
        />
      )}
      {canDelete && crud.deleting && (
        <ConfirmationDialog
          title={t('Ngừng sử dụng tầng {0}?', crud.deleting.name)}
          description={t('Tầng không còn được chọn khi thêm hoặc sửa phòng. Lịch sử được giữ nguyên.')}
          blocked={
            inUse
              ? t(
                  'Còn {0} phòng đang thuộc tầng này. Hãy chuyển các phòng đó sang tầng khác hoặc ngừng sử dụng chúng trước.',
                  inUse,
                )
              : undefined
          }
          busy={crud.busy}
          confirmLabel={t('Xác nhận ngừng sử dụng')}
          error={crud.deleteError ? message(requestError(crud.deleteError, { verification: true })) : undefined}
          onConfirm={crud.confirmDelete}
          onClose={crud.close}
        />
      )}
    </section>
  );
}
