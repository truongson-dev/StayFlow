import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadFailedState, ToastNotice, Button, ClipboardPen, StatusPill, Text, XStack } from '@di/ui';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatMoney } from '@repo/shared/lib';
import { roomTypeRatesQueryOptions, type RoomTypeRate } from '@repo/entities/pricing';
import { configureRoomRateMutationOptions } from '@repo/features/configure-room-rate';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { RateEditor } from './rate-editor';

/** Price list per room type; `canUpdate` follows `pricing.rate.update`. */
export function RatesPanel({
  client,
  sessionScope,
  accommodationId,
  canUpdate,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  canUpdate: boolean;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const rates = useQuery(roomTypeRatesQueryOptions({ client, sessionScope, accommodationId }));
  const save = useMutation(configureRoomRateMutationOptions({ client, queryClient, sessionScope, accommodationId }));
  const [editing, setEditing] = useState<RoomTypeRate>();
  const price = (value: number | undefined) => (value === undefined ? '—' : formatMoney(value, intl));
  return (
    <section className={surface.list} aria-label={t('Giá phòng')}>
      {rates.isError ? (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void rates.refetch() }} eventKey={rates.error}>
            {message(requestError(rates.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được giá phòng.')} onRetry={() => void rates.refetch()} />
        </>
      ) : rates.isPending ? (
        <Text muted>{t('Đang tải giá phòng…')}</Text>
      ) : rates.data.length === 0 ? (
        <Text muted>{t('Khách sạn chưa có hạng phòng.')}</Text>
      ) : (
        <div className={surface.tableFlat}>
          <DataTable
            fit
            appearance="flat"
            label={t('Giá phòng theo hạng phòng')}
            rows={rates.data}
            rowKey={(row) => row.roomTypeId}
            columns={[
              {
                key: 'type',
                title: t('Hạng phòng'),
                width: 200,
                // The type's internal code stays in the room-type catalog; a rate reads by its name. Only a type out of
                // use is marked; types in use need no "Đang sử dụng" chip on every row (R6 Low).
                render: (row) => (
                  <XStack gap={8} alignItems="center" flexWrap="wrap" minWidth={0}>
                    <Text fontWeight="600" numberOfLines={1}>
                      {row.roomTypeName}
                    </Text>
                    {!row.roomTypeActive && (
                      <StatusPill compact tone="neutral">
                        {t('Ngừng sử dụng')}
                      </StatusPill>
                    )}
                  </XStack>
                ),
              },
              {
                key: 'day',
                title: t('Giá theo ngày'),
                width: 140,
                align: 'right',
                render: (row) => <Text>{price(row.rate?.priceDay)}</Text>,
              },
              {
                key: 'overnight',
                title: t('Giá qua đêm'),
                width: 140,
                align: 'right',
                render: (row) => <Text>{price(row.rate?.priceOvernight)}</Text>,
              },
              {
                key: 'firstHour',
                title: t('Giá giờ đầu'),
                width: 130,
                align: 'right',
                render: (row) => <Text>{price(row.rate?.priceFirstHour)}</Text>,
              },
              {
                key: 'extraHour',
                title: t('Giá mỗi giờ tiếp theo'),
                width: 160,
                align: 'right',
                render: (row) => <Text>{price(row.rate?.priceExtraHour)}</Text>,
              },
              ...(canUpdate
                ? [
                    {
                      key: 'actions',
                      title: t('Thao tác'),
                      width: 120,
                      align: 'right' as const,
                      render: (row: RoomTypeRate) => (
                        <Button
                          intent="link"
                          compactAction
                          icon={<ClipboardPen size={14} color="$primary" />}
                          onPress={() => {
                            save.reset();
                            setEditing(row);
                          }}
                        >
                          {row.rate ? t('Sửa giá') : t('Đặt giá')}
                        </Button>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
      {editing && (
        <RateEditor
          roomType={editing}
          busy={save.isPending}
          error={save.error ? message(requestError(save.error)) : undefined}
          onClose={() => !save.isPending && setEditing(undefined)}
          onSave={(input) =>
            save.mutate({ roomTypeId: editing.roomTypeId, input }, { onSuccess: () => setEditing(undefined) })
          }
        />
      )}
    </section>
  );
}
