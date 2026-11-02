import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { ListChecks, Layers } from '@di/ui';
import { ViewSwitcher } from '@di/ui/data-workspace.web';
import { usePagination, surfaceStyles as surface, Pagination } from '@di/ui/desktop.web';
import { SelectField } from '@di/ui/desktop.web';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Text,
  YStack,
  XStack,
  Input,
  StatusPill,
  Search,
  Plus,
  Tabs,
  type DataColumn,
} from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import {
  roomCollectionQueryOptions,
  floorCollectionQueryOptions,
  roomTypeCollectionQueryOptions,
  roomStatusCollectionQueryOptions,
  type Room,
} from '@repo/entities/property';
import { dashboardQueryOptions } from '@repo/entities/report';
import { createConfigureRoom } from '@repo/features/configure-room';
import { createChangeRoomStatus } from '@repo/features/change-room-status';
import { RoomOperationalStatus } from '@/widgets/room-operational-status';
import { RoomEditor } from '@/widgets/room-editor';
import { RoomOverview } from '@/widgets/room-overview';
import { ConfirmationDialog } from '@/shared/ui';
import { FloorCreator, RoomTypeCreator } from './catalog-item-creators';
import { RoomTypeCatalog } from './room-type-catalog';
import { FloorCatalog } from './floor-catalog';
import type { RoomTypeWorkflow } from '../model/room-type-workflow';
import { useConsoleText } from '@/shared/i18n';
import { statusTone, roomStatusTone, roomStatusLabel, useActiveScope, requestError } from '@/shared/lib';
import styles from './owner-rooms.module.css';

export function OwnerRoomsPage({
  client,
  sessionScope,
  accommodationId,
  getScope,
  initialSearch,
  can,
  native,
  roomTypeWorkflow,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
  initialSearch?: string;
  can: (permission: string) => boolean;
  native: boolean;
  /** The room type steps, composed by the App layer from the room type and room rate features. */
  roomTypeWorkflow: RoomTypeWorkflow;
}) {
  const { t, message } = useConsoleText();
  const queryClient = useQueryClient();
  const currentScope = useActiveScope(getScope);
  const deps = { client, sessionScope, accommodationId };
  const canReadFloors = can('property.floor.read');
  const canReadTypes = can('property.room_type.read');
  const canReadStatuses = can('property.room_status.read');
  const canEditReferences = canReadFloors && canReadTypes && canReadStatuses;
  const canCreate = can('property.room.create') && canEditReferences;
  const canUpdate = can('property.room.update') && canEditReferences;
  const canDelete = can('property.room.delete');
  // The same gates as the "Thêm tầng" / "Thêm hạng phòng" buttons of the catalogs.
  const canCreateFloor = can('property.floor.create');
  const canCreateType = can('property.room_type.create');
  // A new room type is priced in the same form, only where StayFlow keeps the prices (an external PMS prices its own).
  const pricesNewTypes = native && can('pricing.rate.update');
  const canChangeStatus = native && can('property.room.update') && canReadStatuses;
  const rooms = useQuery(roomCollectionQueryOptions(deps, { includeInactive: true }));
  const floors = useQuery({ ...floorCollectionQueryOptions(deps, { includeInactive: true }), enabled: canReadFloors });
  const types = useQuery({ ...roomTypeCollectionQueryOptions(deps, { includeInactive: true }), enabled: canReadTypes });
  const statuses = useQuery({
    ...roomStatusCollectionQueryOptions(deps, { includeInactive: true }),
    enabled: canReadStatuses,
  });
  const dashboard = useQuery({ ...dashboardQueryOptions(deps, null), enabled: can('reporting.dashboard.read') });
  const floorRows = canReadFloors ? (floors.data ?? []) : [];
  const typeRows = canReadTypes ? (types.data ?? []) : [];
  const statusRows = canReadStatuses ? (statuses.data ?? []) : [];
  const feature = useMemo(
    () =>
      createConfigureRoom({
        client,
        queryClient,
        sessionScope,
        accommodationId,
        getScope: currentScope,
      }),
    [client, queryClient, sessionScope, accommodationId, currentScope],
  );
  useEffect(() => () => feature.reset(), [feature]);
  const operationalStatus = useMutation(
    createChangeRoomStatus({ client, queryClient, sessionScope, accommodationId, getScope: currentScope }),
  );
  const [changingStatus, setChangingStatus] = useState<Room>();
  const create = useMutation(feature.mutations.create);
  const update = useMutation(feature.mutations.update);
  const remove = useMutation(feature.mutations.delete);
  const activate = useMutation(feature.mutations.activate);
  const [editing, setEditing] = useState<Room | null | undefined>();
  const [deleting, setDeleting] = useState<Room>();
  const [activating, setActivating] = useState<Room>();
  const [selectedSection, setSection] = useState<'rooms' | 'types' | 'floors'>('rooms');
  const section =
    (selectedSection === 'types' && !canReadTypes) || (selectedSection === 'floors' && !canReadFloors)
      ? 'rooms'
      : selectedSection;
  const [selectedTab, setTab] = useState('list');
  const tab = canReadFloors ? selectedTab : 'list';
  // Presentation-only filters applied to the loaded collection.
  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  useEffect(() => {
    if (initialSearch === undefined) return;
    setSection('rooms');
    setTab('list');
    setSearch(initialSearch);
    setFloorFilter('');
    setTypeFilter('');
    setStatusFilter('');
  }, [initialSearch]);
  const busy =
    operationalStatus.isPending || create.isPending || update.isPending || remove.isPending || activate.isPending;
  const queries = [
    rooms,
    ...(canReadFloors ? [floors] : []),
    ...(canReadTypes ? [types] : []),
    ...(canReadStatuses ? [statuses] : []),
  ];
  const loading = queries.some((query) => query.isPending);
  const failed = queries.some((query) => query.isError);
  const floorName = (id: string) => floorRows.find((floor) => floor.id === id)?.name ?? '—';
  const typeName = (id: string) => typeRows.find((type) => type.id === id)?.name ?? '—';
  const statusOf = (id: string) => statusRows.find((status) => status.id === id);
  const display = useMemo(
    () =>
      tab === 'floors'
        ? [...(rooms.data ?? [])].sort(
            (a, b) =>
              (floorRows.find((f) => f.id === a.floorId)?.sortOrder ?? 0) -
                (floorRows.find((f) => f.id === b.floorId)?.sortOrder ?? 0) ||
              a.code.localeCompare(b.code, 'vi', { numeric: true }),
          )
        : (rooms.data ?? []),
    [tab, rooms.data, floors.data, canReadFloors],
  );
  const needle = search.trim().toLocaleLowerCase('vi');
  const visible = useMemo(
    () =>
      display.filter(
        (room) =>
          (!canReadFloors || !floorFilter || room.floorId === floorFilter) &&
          (!canReadTypes || !typeFilter || room.roomTypeId === typeFilter) &&
          (!canReadStatuses || !statusFilter || room.roomStatusId === statusFilter) &&
          (!needle ||
            [room.code, room.name ?? '', floorName(room.floorId), typeName(room.roomTypeId)]
              .join(' ')
              .toLocaleLowerCase('vi')
              .includes(needle)),
      ),
    // Include read capabilities so revoking access also removes cached names and filters.
    [
      display,
      floorFilter,
      typeFilter,
      statusFilter,
      needle,
      floors.data,
      types.data,
      canReadFloors,
      canReadTypes,
      canReadStatuses,
    ],
  );
  const paging = usePagination(visible);
  // "Theo tầng" lays out every room of each floor (Low 2); only the flat list is paged.
  const shown = tab === 'floors' ? visible : paging.rows;
  const filtering = !!(
    needle ||
    (canReadFloors && floorFilter) ||
    (canReadTypes && typeFilter) ||
    (canReadStatuses && statusFilter)
  );
  function reset() {
    feature.reset();
    operationalStatus.reset();
    create.reset();
    update.reset();
    remove.reset();
    activate.reset();
  }
  function close() {
    if (busy) return;
    reset();
    setEditing(undefined);
    setChangingStatus(undefined);
    setDeleting(undefined);
    setActivating(undefined);
  }
  function requestActivate(room: Room) {
    activate.mutate(room.id, {
      onSuccess: () => {
        setActivating(undefined);
        reset();
      },
    });
  }

  // "Theo tầng" groups the rooms under their floor, in floor order; the floor column then says nothing new.
  const floorGroups = (rows: readonly Room[]) =>
    rows.reduce<{ floorId: string; rooms: Room[] }[]>((groups, room) => {
      const last = groups[groups.length - 1];
      if (last?.floorId === room.floorId) last.rooms.push(room);
      else groups.push({ floorId: room.floorId, rooms: [room] });
      return groups;
    }, []);
  const roomColumns: DataColumn<Room>[] = [
    {
      key: 'code',
      title: t('Phòng'),
      width: 160,
      render: (room) => (
        <YStack gap={2} minWidth={0}>
          <Text fontWeight="600" fontSize={15} numberOfLines={1}>
            {room.code}
          </Text>
          {room.name && room.name !== room.code && (
            <Text muted fontSize={12} numberOfLines={1}>
              {room.name}
            </Text>
          )}
        </YStack>
      ),
    },
    {
      key: 'floor',
      title: t('Tầng'),
      width: 150,
      render: (room) => <Text numberOfLines={1}>{floorName(room.floorId)}</Text>,
    },
    {
      key: 'type',
      title: t('Hạng phòng'),
      width: 190,
      render: (room) => <Text numberOfLines={1}>{typeName(room.roomTypeId)}</Text>,
    },
    {
      key: 'status',
      title: t('Tình trạng'),
      width: 170,
      // A room out of use says so in place of its housekeeping status; rooms in use need no "Đang sử dụng" chip.
      render: (room) => {
        if (!room.isActive)
          return (
            <StatusPill compact tone={statusTone(false)}>
              {t('Ngừng sử dụng')}
            </StatusPill>
          );
        const status = statusOf(room.roomStatusId);
        return (
          <StatusPill compact tone={roomStatusTone(status?.code ?? '')}>
            {status ? roomStatusLabel(status.code, status.name, t) : '—'}
          </StatusPill>
        );
      },
    },
    {
      key: 'actions',
      title: t('Thao tác'),
      width: 90,
      align: 'right',
      render: (room) =>
        (room.isActive ? canUpdate || canChangeStatus || canDelete : canDelete) ? (
          <XStack justifyContent="flex-end">
            <CardActionsMenu
              label={t('Tùy chọn phòng {0}', room.code)}
              width={208}
              options={
                room.isActive
                  ? [
                      ...(canUpdate
                        ? [
                            {
                              label: t('Chỉnh sửa phòng'),
                              onSelect: () => {
                                if (busy) return;
                                reset();
                                setEditing(room);
                              },
                            },
                          ]
                        : []),
                      ...(canChangeStatus
                        ? [
                            {
                              label: t('Đổi trạng thái vận hành'),
                              onSelect: () => {
                                if (busy) return;
                                reset();
                                setChangingStatus(room);
                              },
                            },
                          ]
                        : []),
                      ...(canDelete
                        ? [
                            {
                              label: t('Ngừng sử dụng'),
                              destructive: true,
                              separatorBefore: true,
                              onSelect: () => {
                                if (busy) return;
                                reset();
                                setDeleting(room);
                              },
                            },
                          ]
                        : []),
                    ]
                  : [
                      {
                        label: t('Kích hoạt lại'),
                        onSelect: () => {
                          if (busy) return;
                          reset();
                          setActivating(room);
                        },
                      },
                    ]
              }
            />
          </XStack>
        ) : null,
    },
  ];

  return (
    <YStack gap={16} minWidth={0}>
      {loading && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải phòng…')}</Text>
        </div>
      )}
      {failed && (
        <>
          <ToastNotice
            action={{ label: t('Thử lại'), onPress: () => void Promise.all(queries.map((query) => query.refetch())) }}
            eventKey={queries.find((query) => query.isError)?.error}
          >
            {t('Không tải được danh mục phòng.')}
          </ToastNotice>
          <LoadFailedState
            message={t('Chưa tải được danh mục phòng.')}
            onRetry={() => void Promise.all(queries.map((query) => query.refetch()))}
          />
        </>
      )}
      {!loading && !failed && (
        <Tabs
          label={t('Danh mục')}
          items={[
            { value: 'rooms', label: t('Phòng'), count: rooms.data?.length ?? 0 },
            ...(canReadTypes ? [{ value: 'types', label: t('Hạng phòng'), count: typeRows.length }] : []),
            ...(canReadFloors ? [{ value: 'floors', label: t('Tầng'), count: floorRows.length }] : []),
          ]}
          value={section}
          onChange={(value) => setSection(value as typeof section)}
        />
      )}
      {!loading && !failed && section === 'types' && (
        <RoomTypeCatalog
          can={can}
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          getScope={currentScope}
          roomTypes={typeRows}
          rooms={rooms.data ?? []}
          pricing={pricesNewTypes}
          workflow={roomTypeWorkflow}
        />
      )}
      {!loading && !failed && section === 'floors' && (
        <FloorCatalog
          can={can}
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          getScope={currentScope}
          floors={floorRows}
          rooms={rooms.data ?? []}
        />
      )}
      {!loading && !failed && section === 'rooms' && (
        <>
          {canReadStatuses && (
            <RoomOverview
              rooms={rooms.data ?? []}
              statuses={statusRows}
              days={can('reporting.dashboard.read') ? dashboard.data?.kpi.days : undefined}
            />
          )}
          <section className={surface.list} aria-label={t('Danh sách phòng')}>
            <div data-console-toolbar="true" className={surface.toolbar}>
              <div data-console-toolbar="true" className={surface.toolbarRow}>
                <h2 className={surface.toolbarTitle}>{t('Danh sách phòng')}</h2>
                <ViewSwitcher
                  label={t('Sắp xếp')}
                  value={tab}
                  onValueChange={setTab}
                  options={[
                    { value: 'list', label: t('Danh sách'), icon: ListChecks },
                    ...(canReadFloors ? [{ value: 'floors', label: t('Theo tầng'), icon: Layers }] : []),
                  ]}
                />
              </div>
              <div data-console-toolbar="true" className={surface.toolbarRow}>
                <div className={surface.searchGroup}>
                  <label className={surface.search}>
                    <Search size={16} color="$muted" />
                    <Input
                      appearance="embedded"
                      aria-label={t('Tìm phòng, tầng, hạng phòng')}
                      placeholder={t('Tìm phòng, tầng, hạng phòng…')}
                      value={search}
                      onChangeText={setSearch}
                    />
                  </label>
                  {(canReadFloors || canReadTypes || canReadStatuses) && (
                    <SearchFilters label={t('Lọc')} closeLabel={t('Đóng')}>
                      {canReadFloors && (
                        <div className={surface.filter}>
                          <SelectField
                            appearance="popover"
                            accessibilityLabel={t('Lọc theo tầng')}
                            value={floorFilter}
                            onValueChange={setFloorFilter}
                            options={[
                              { value: '', label: t('Tất cả tầng') },
                              ...floorRows.map((floor) => ({ value: floor.id, label: floor.name })),
                            ]}
                          />
                        </div>
                      )}
                      {canReadTypes && (
                        <div className={surface.filter}>
                          <SelectField
                            appearance="popover"
                            accessibilityLabel={t('Lọc theo hạng phòng')}
                            value={typeFilter}
                            onValueChange={setTypeFilter}
                            options={[
                              { value: '', label: t('Tất cả hạng phòng') },
                              ...typeRows.map((type) => ({ value: type.id, label: type.name })),
                            ]}
                          />
                        </div>
                      )}
                      {canReadStatuses && (
                        <div className={surface.filter}>
                          <SelectField
                            appearance="popover"
                            accessibilityLabel={t('Lọc theo tình trạng')}
                            value={statusFilter}
                            onValueChange={setStatusFilter}
                            options={[
                              { value: '', label: t('Tất cả tình trạng') },
                              ...statusRows.map((status) => ({
                                value: status.id,
                                label: roomStatusLabel(status.code, status.name, t),
                              })),
                            ]}
                          />
                        </div>
                      )}
                    </SearchFilters>
                  )}
                </div>
                {canCreate && (
                  <Button
                    className={styles.add}
                    onPress={() => {
                      if (busy) return;
                      reset();
                      setEditing(null);
                    }}
                  >
                    <Plus size={16} color="$primaryForeground" />
                    {t('Thêm phòng')}
                  </Button>
                )}
              </div>
            </div>
            <div className={surface.tableFlat}>
              {tab === 'floors' ? (
                shown.length === 0 ? (
                  <div className={surface.state}>
                    <Text muted role="status">
                      {filtering ? t('Không có kết quả phù hợp') : t('Chưa có phòng')}
                    </Text>
                  </div>
                ) : (
                  floorGroups(shown).map((group) => (
                    <section key={group.floorId} className={styles.floorGroup} aria-label={floorName(group.floorId)}>
                      <h3 className={styles.floorHeading}>
                        {floorName(group.floorId)}
                        <span>{t('{0} phòng', group.rooms.length)}</span>
                      </h3>
                      <div className={styles.table}>
                        <DataTable
                          fit
                          appearance="flat"
                          label={t('Phòng ở {0}', floorName(group.floorId))}
                          rows={group.rooms}
                          rowKey={(room) => room.id}
                          columns={roomColumns.filter((column) => column.key !== 'floor')}
                        />
                      </div>
                    </section>
                  ))
                )
              ) : (
                <div className={styles.table}>
                  <DataTable
                    fit
                    appearance="flat"
                    label={t('Danh sách phòng')}
                    emptyMessage={t('Chưa có phòng')}
                    filtered={filtering}
                    rows={shown}
                    rowKey={(room) => room.id}
                    columns={roomColumns}
                  />
                </div>
              )}
            </div>
            <div data-console-toolbar="true" className={surface.footer}>
              <span>
                {filtering
                  ? t('{0} kết quả trong tổng số {1} phòng', visible.length, display.length)
                  : t('{0} phòng', display.length)}
              </span>
              {filtering && (
                <Button
                  intent="link"
                  onPress={() => {
                    setSearch('');
                    setFloorFilter('');
                    setTypeFilter('');
                    setStatusFilter('');
                  }}
                >
                  {t('Xóa bộ lọc')}
                </Button>
              )}
              {tab === 'list' && (
                <Pagination
                  page={paging.page}
                  total={paging.total}
                  size={paging.size}
                  onPage={paging.setPage}
                  label={t('Phân trang phòng')}
                />
              )}
            </div>
          </section>
        </>
      )}
      {canChangeStatus && changingStatus && (
        <RoomOperationalStatus
          key={changingStatus.id}
          room={rooms.data?.find((room) => room.id === changingStatus.id) ?? changingStatus}
          statuses={statusRows}
          busy={busy}
          error={operationalStatus.error ? message(requestError(operationalStatus.error)) : undefined}
          onClose={close}
          onSave={(input) =>
            operationalStatus.mutate(input, {
              onSuccess: () => {
                setChangingStatus(undefined);
                reset();
              },
            })
          }
        />
      )}
      {editing !== undefined && (editing ? canUpdate : canCreate) && (
        <RoomEditor
          key={editing?.id ?? 'new'}
          room={editing ? (rooms.data?.find((room) => room.id === editing.id) ?? editing) : null}
          floors={floorRows}
          types={typeRows}
          statuses={statusRows}
          busy={busy}
          failure={create.error ?? update.error ?? undefined}
          renderFloorEditor={
            canCreateFloor
              ? (creation) => (
                  <FloorCreator
                    {...creation}
                    client={client}
                    sessionScope={sessionScope}
                    accommodationId={accommodationId}
                    getScope={currentScope}
                    floors={floorRows}
                  />
                )
              : undefined
          }
          renderRoomTypeEditor={
            canCreateType
              ? (creation) => (
                  <RoomTypeCreator
                    {...creation}
                    client={client}
                    sessionScope={sessionScope}
                    accommodationId={accommodationId}
                    getScope={currentScope}
                    roomTypes={typeRows}
                    pricing={pricesNewTypes}
                    workflow={roomTypeWorkflow}
                  />
                )
              : undefined
          }
          onClose={close}
          onSave={(input) => {
            const callbacks = {
              onSuccess: () => {
                setEditing(undefined);
                reset();
              },
            };
            if (editing)
              update.mutate(
                {
                  id: editing.id,
                  input: {
                    ...input,
                    roomStatusId:
                      rooms.data?.find((room) => room.id === editing.id)?.roomStatusId ?? editing.roomStatusId,
                  },
                },
                callbacks,
              );
            else create.mutate(input, callbacks);
          }}
        />
      )}
      {canDelete && deleting && (
        <ConfirmationDialog
          title={t('Ngừng sử dụng phòng {0}?', deleting.code)}
          description={t('Phòng không còn được chọn cho lượt lưu trú mới. Lịch sử được giữ nguyên.')}
          busy={busy}
          confirmLabel={t('Xác nhận ngừng sử dụng')}
          error={remove.error ? message(requestError(remove.error)) : undefined}
          onConfirm={() =>
            remove.mutate(deleting.id, {
              onSuccess: () => {
                setDeleting(undefined);
                reset();
              },
            })
          }
          onClose={close}
        />
      )}
      {canDelete && activating && (
        <ConfirmationDialog
          title={t('Kích hoạt lại phòng {0}?', activating.code)}
          description={t('Phòng quay lại trạng thái Đang sử dụng và có thể được chọn cho lượt lưu trú mới.')}
          busy={busy}
          confirmLabel={t('Xác nhận kích hoạt')}
          error={activate.error ? message(requestError(activate.error)) : undefined}
          onConfirm={() => requestActivate(activating)}
          onClose={close}
        />
      )}
    </YStack>
  );
}
