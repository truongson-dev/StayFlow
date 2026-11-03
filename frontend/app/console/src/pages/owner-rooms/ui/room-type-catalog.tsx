import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { usePagination, surfaceStyles as surface, Pagination } from '@di/ui/desktop.web';
import { useMemo, useState } from 'react';
import { Button, Text, YStack, XStack, Input, StatusPill, Search, Plus, Bed, Users, UserRound } from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import type { Room, RoomType } from '@repo/entities/property';
import { RoomTypeEditor } from '@/widgets/room-type-editor';
import { ConfirmationDialog } from '@/shared/ui';
import { useConsoleText } from '@/shared/i18n';
import { statusTone, requestError } from '@/shared/lib';
import type { RoomTypeWorkflow } from '../model/room-type-workflow';
import { useRoomTypeCrud } from '../model/use-room-type-crud';
import styles from './owner-rooms.module.css';

function Capacity({ adults, children }: { adults: number; children: number }) {
  const { t } = useConsoleText();
  return (
    <div className={styles.capacity}>
      <span className={styles.chip}>
        <Users size={14} />
        {t('{0} người lớn', adults)}
      </span>
      <span className={styles.chip} data-quiet={children === 0 || undefined}>
        <UserRound size={14} />
        {t('{0} trẻ em', children)}
      </span>
    </div>
  );
}

/** Room type catalog of the selected hotel: list, create, edit and confirmed deactivation. */
export function RoomTypeCatalog({
  client,
  sessionScope,
  accommodationId,
  getScope,
  roomTypes,
  rooms,
  can,
  pricing,
  workflow,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
  roomTypes: readonly RoomType[];
  rooms: readonly Room[];
  can: (permission: string) => boolean;
  /** A new room type is saved with its prices; see `RoomTypeEditor`. */
  pricing: boolean;
  workflow: RoomTypeWorkflow;
}) {
  const { t, message } = useConsoleText();
  const canCreate = can('property.room_type.create');
  const canUpdate = can('property.room_type.update');
  const canDelete = can('property.room_type.delete');
  const crud = useRoomTypeCrud(workflow, { client, sessionScope, accommodationId, getScope });
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase('vi');
  // Only rooms in use block a deactivation (backend CatalogIntegrity.requireUnused).
  const roomCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const room of rooms) if (room.isActive) counts.set(room.roomTypeId, (counts.get(room.roomTypeId) ?? 0) + 1);
    return counts;
  }, [rooms]);
  const visible = useMemo(
    () =>
      [...roomTypes]
        .sort(
          (a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, 'vi', { numeric: true }),
        )
        .filter((type) => !needle || `${type.code} ${type.name}`.toLocaleLowerCase('vi').includes(needle)),
    [roomTypes, needle],
  );
  const paging = usePagination(visible);
  const inUse = crud.deleting ? (roomCount.get(crud.deleting.id) ?? 0) : 0;
  return (
    <section className={surface.list} aria-label={t('Hạng phòng')}>
      <div data-console-toolbar="true" className={surface.toolbar}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <label className={`${surface.search} ${surface.searchGrow}`}>
            <Search size={16} color="$muted" />
            <Input
              appearance="embedded"
              aria-label={t('Tìm hạng phòng')}
              placeholder={t('Tìm theo mã hoặc tên hạng phòng…')}
              value={search}
              onChangeText={setSearch}
            />
          </label>
          {canCreate && (
            <Button className={styles.add} onPress={() => crud.openEditor(null)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Thêm hạng phòng')}
            </Button>
          )}
        </div>
      </div>
      {roomTypes.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <Bed size={26} />
          </span>
          <Text fontWeight="700" fontSize={16}>
            {t('Chưa có hạng phòng nào')}
          </Text>
          <Text muted textAlign="center">
            {t(
              'Hạng phòng gom các phòng cùng tiêu chuẩn và sức chứa, ví dụ Standard, Deluxe. Bạn cần ít nhất một hạng phòng trước khi thêm phòng.',
            )}
          </Text>
          {canCreate && (
            <Button onPress={() => crud.openEditor(null)}>
              <Plus size={16} color="$primaryForeground" />
              {t('Thêm hạng phòng đầu tiên')}
            </Button>
          )}
        </div>
      ) : (
        <div className={surface.tableFlat}>
          <div className={styles.table}>
            <DataTable
              fit
              appearance="flat"
              label={t('Hạng phòng, Sức chứa tiêu chuẩn, Sức chứa tối đa, Số phòng, Sử dụng, Thao tác')}
              rows={paging.rows}
              rowKey={(type) => type.id}
              columns={[
                {
                  key: 'name',
                  title: t('Hạng phòng'),
                  width: 220,
                  render: (type) => (
                    <YStack gap={2} minWidth={0}>
                      <Text fontWeight="600" fontSize={15} numberOfLines={1}>
                        {type.name}
                      </Text>
                      <Text muted fontSize={12} numberOfLines={1}>
                        {t('Mã: {0}', type.code)}
                      </Text>
                    </YStack>
                  ),
                },
                {
                  key: 'standard',
                  title: t('Sức chứa tiêu chuẩn'),
                  width: 230,
                  render: (type) => <Capacity adults={type.standardAdult} children={type.standardChildren} />,
                },
                {
                  key: 'max',
                  title: t('Sức chứa tối đa'),
                  width: 230,
                  render: (type) => <Capacity adults={type.maxAdult} children={type.maxChildren} />,
                },
                {
                  key: 'rooms',
                  title: t('Số phòng'),
                  width: 110,
                  render: (type) => <Text fontWeight="600">{roomCount.get(type.id) ?? 0}</Text>,
                },
                {
                  key: 'usage',
                  title: t('Sử dụng'),
                  width: 160,
                  render: (type) => {
                    return (
                      <StatusPill compact tone={statusTone(type.isActive)}>
                        {type.isActive ? t('Đang sử dụng') : t('Ngừng sử dụng')}
                      </StatusPill>
                    );
                  },
                },
                {
                  key: 'actions',
                  title: t('Thao tác'),
                  width: 90,
                  align: 'right',
                  render: (type) =>
                    type.isActive && (canUpdate || canDelete) ? (
                      <XStack justifyContent="flex-end">
                        <CardActionsMenu
                          label={t('Tùy chọn hạng phòng {0}', type.name)}
                          width={208}
                          options={[
                            ...(canUpdate
                              ? [{ label: t('Chỉnh sửa hạng phòng'), onSelect: () => crud.openEditor(type) }]
                              : []),
                            ...(canDelete
                              ? [
                                  {
                                    label: t('Ngừng sử dụng'),
                                    destructive: true,
                                    separatorBefore: true,
                                    onSelect: () => crud.openDelete(type),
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
      {roomTypes.length > 0 && (
        <div data-console-toolbar="true" className={surface.footer}>
          <span>
            {needle
              ? t('{0} kết quả trong tổng số {1} hạng phòng', visible.length, roomTypes.length)
              : t('Hiển thị {0} hạng phòng', roomTypes.length)}
          </span>
          <Pagination
            page={paging.page}
            total={paging.total}
            size={paging.size}
            onPage={paging.setPage}
            label={t('Phân trang hạng phòng')}
          />
        </div>
      )}
      {crud.editing !== undefined && (crud.editing ? canUpdate : canCreate) && (
        <RoomTypeEditor
          key={crud.editing?.id ?? 'new'}
          roomType={crud.editing}
          takenCodes={roomTypes.filter((type) => type.id !== crud.editing?.id).map((type) => type.code)}
          busy={crud.busy}
          error={crud.saveError ? message(requestError(crud.saveError)) : undefined}
          pricing={pricing}
          created={crud.created}
          onClose={crud.close}
          onSave={(save) => crud.save(save)}
        />
      )}
      {canDelete && crud.deleting && (
        <ConfirmationDialog
          title={t('Ngừng sử dụng hạng phòng {0}?', crud.deleting.name)}
          description={t('Hạng phòng không còn được chọn khi thêm hoặc sửa phòng. Lịch sử được giữ nguyên.')}
          blocked={
            inUse
              ? t(
                  'Còn {0} phòng đang dùng hạng phòng này. Hãy chuyển các phòng đó sang hạng khác hoặc ngừng sử dụng chúng trước.',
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
