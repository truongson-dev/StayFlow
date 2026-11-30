import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, Button, StatusPill, Text, XStack } from '@di/ui';
import { CardActionsMenu, DesktopOverlay, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import {
  seasonCollectionQueryOptions,
  seasonState,
  type RoomTypeRate,
  type Season,
  type SeasonState,
} from '@repo/entities/pricing';
import { manageSeasonMutations, type SeasonInput } from '@repo/features/manage-season';
import { useConsoleText } from '@/shared/i18n';
import { formatBusinessDate } from '@repo/shared/lib';
import { requestError, useHotelToday } from '@/shared/lib';
import { SeasonEditor } from './season-editor';

const stateLabels: Readonly<Record<SeasonState, string>> = {
  ACTIVE: 'Đang áp dụng',
  PAUSED: 'Tạm dừng',
  NOT_STARTED: 'Chưa bắt đầu',
  ENDED: 'Đã kết thúc',
};
const stateTone = (state: SeasonState) =>
  state === 'ACTIVE' ? 'success' : state === 'PAUSED' ? 'danger' : state === 'NOT_STARTED' ? 'info' : 'neutral';

/** Seasonal price rules; each write follows its own `pricing.season.*` grant. */
export function SeasonsPanel({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  roomTypes,
  rights,
  creating,
  onCloseCreation,
}: {
  creating: boolean;
  onCloseCreation: () => void;
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  roomTypes: readonly RoomTypeRate[];
  rights: { create: boolean; update: boolean; delete: boolean };
}) {
  const { t, message, intl } = useConsoleText();
  const today = useHotelToday(timeZone);
  const queryClient = useQueryClient();
  const seasons = useQuery(seasonCollectionQueryOptions({ client, sessionScope, accommodationId }));
  const mutations = manageSeasonMutations({ client, queryClient, sessionScope, accommodationId });
  const create = useMutation(mutations.create);
  const update = useMutation(mutations.update);
  const remove = useMutation(mutations.remove);
  const [editing, setEditing] = useState<Season>();
  const editor = creating && rights.create ? null : editing;
  const [deleting, setDeleting] = useState<Season>();
  const busy = create.isPending || update.isPending || remove.isPending;
  const typeName = (id: string | null) =>
    id === null ? t('Tất cả hạng phòng') : (roomTypes.find((type) => type.roomTypeId === id)?.roomTypeName ?? id);
  const day = (date: string) => formatBusinessDate(date, intl);
  const open = (season: Season) => {
    create.reset();
    update.reset();
    setEditing(season);
  };
  const closeEditor = () => {
    setEditing(undefined);
    onCloseCreation();
    create.reset();
    update.reset();
  };
  const saveError = create.error ?? update.error;
  return (
    <section className={surface.list} aria-label={t('Giá mùa')}>
      {seasons.isError ? (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void seasons.refetch() }} eventKey={seasons.error}>
            {message(requestError(seasons.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được giá mùa.')} onRetry={() => void seasons.refetch()} />
        </>
      ) : seasons.isPending ? (
        <Text muted>{t('Đang tải giá mùa…')}</Text>
      ) : seasons.data.length === 0 ? (
        <Text muted>{t('Chưa có giá mùa nào.')}</Text>
      ) : (
        <div className={surface.tableFlat}>
          <DataTable
            fit
            appearance="flat"
            label={t('Tên, Áp dụng cho, Khoảng ngày, Điều chỉnh, Trạng thái, Thao tác')}
            rows={seasons.data}
            rowKey={(season) => season.id}
            columns={[
              {
                key: 'name',
                title: t('Tên'),
                width: 200,
                render: (season) => (
                  <Text fontWeight="600" numberOfLines={1}>
                    {season.name}
                  </Text>
                ),
              },
              {
                key: 'type',
                title: t('Áp dụng cho'),
                width: 170,
                render: (season) => <Text numberOfLines={1}>{typeName(season.roomTypeId)}</Text>,
              },
              {
                key: 'range',
                title: t('Khoảng ngày'),
                width: 230,
                render: (season) => <Text>{`${day(season.fromDate)} – ${day(season.toDate)}`}</Text>,
              },
              {
                key: 'delta',
                title: t('Điều chỉnh'),
                width: 110,
                align: 'right',
                render: (season) => <Text>{`${season.deltaPct > 0 ? '+' : ''}${season.deltaPct}%`}</Text>,
              },
              {
                key: 'status',
                title: t('Trạng thái'),
                width: 140,
                render: (season) => {
                  const state = seasonState(season, today);
                  return (
                    <StatusPill compact tone={stateTone(state)}>
                      {t(stateLabels[state])}
                    </StatusPill>
                  );
                },
              },
              ...(rights.update || rights.delete
                ? [
                    {
                      key: 'actions',
                      title: t('Thao tác'),
                      width: 90,
                      align: 'right' as const,
                      render: (season: Season) => (
                        <XStack justifyContent="flex-end">
                          <CardActionsMenu
                            label={t('Tùy chọn giá mùa {0}', season.name)}
                            width={200}
                            options={[
                              ...(rights.update ? [{ label: t('Chỉnh sửa'), onSelect: () => open(season) }] : []),
                              ...(rights.delete
                                ? [
                                    {
                                      label: t('Xóa giá mùa'),
                                      destructive: true,
                                      separatorBefore: rights.update,
                                      onSelect: () => {
                                        remove.reset();
                                        setDeleting(season);
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </XStack>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
      {editor !== undefined && (
        <SeasonEditor
          key={editor?.id ?? 'new'}
          season={editor}
          roomTypes={roomTypes}
          busy={busy}
          error={saveError ? message(requestError(saveError)) : undefined}
          onClose={() => !busy && closeEditor()}
          onSave={(input: SeasonInput) => {
            const done = { onSuccess: closeEditor };
            if (editor) update.mutate({ id: editor.id, input }, done);
            else create.mutate(input, done);
          }}
        />
      )}
      {deleting && (
        <DesktopOverlay
          mode="dialog"
          title={t('Xóa giá mùa {0}?', deleting.name)}
          onClose={() => !remove.isPending && setDeleting(undefined)}
          footer={
            <>
              <Button intent="outline" disabled={remove.isPending} onPress={() => setDeleting(undefined)}>
                {t('Hủy')}
              </Button>
              <Button
                intent="danger"
                disabled={remove.isPending}
                onPress={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) })}
              >
                {remove.isPending ? t('Đang xử lý…') : t('Xóa')}
              </Button>
            </>
          }
        >
          <Text>{t('Giá mùa bị xóa hẳn và không còn tác động đến giá phòng. Không thể hoàn tác.')}</Text>
          {remove.error && (
            <ToastNotice tone="error" eventKey={remove.error}>
              {message(requestError(remove.error))}
            </ToastNotice>
          )}
        </DesktopOverlay>
      )}
    </section>
  );
}
