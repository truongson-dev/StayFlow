import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, Spinner, Text, ToastNotice, YStack } from '@di/ui';
import { checkinOptionsQueryOptions } from '@repo/entities/checkin-group';
import type { HttpClient } from '@repo/shared/api';
import { SelectPopover } from '@di/ui/select-popover.web';
import { useGuestText } from '@/shared/lib';

/** Hotel catalog and live, date-scoped counts. A choice expresses a preference and never holds inventory. */
export function RoomPreferencePicker({
  client,
  accommodationId,
  checkInDate,
  checkOutDate,
  value,
  onChange,
}: {
  client: HttpClient;
  accommodationId: string;
  checkInDate: string;
  checkOutDate: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useGuestText();
  const options = useQuery({
    ...checkinOptionsQueryOptions(client, accommodationId, { checkInDate, checkOutDate }),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const countLabel = (count: number) => (count === 1 ? t('Còn 1 phòng') : t('Còn {0} phòng', count));
  const [unavailable, setUnavailable] = useState<string | null>(null);
  useEffect(() => {
    if (!options.data || options.isFetching || !value) return;
    const room = options.data.roomTypes.find((type) => type.id === value);
    if (!room || room.availableCount === 0) {
      setUnavailable(value);
      onChange('');
    }
  }, [options.data, options.isFetching, value, onChange]);
  return (
    <YStack gap="$md">
      <Text muted>{t('Số phòng trống theo ngày đã chọn. Lễ tân xác nhận phòng khi bạn đến.')}</Text>
      {options.isPending && <Spinner aria-label={t('Đang tải số phòng trống')} />}
      {options.isError && (
        <>
          <ToastNotice eventKey={options.error}>{t('Chưa tải được số phòng trống. Vui lòng thử lại.')}</ToastNotice>
          <LoadFailedState message={t('Chưa tải được số phòng trống.')} onRetry={() => void options.refetch()} />
        </>
      )}
      {unavailable && (
        <ToastNotice eventKey={unavailable}>
          {t('Hạng phòng bạn chọn đã hết hoặc thay đổi. Vui lòng chọn lại hoặc nhờ lễ tân tư vấn.')}
        </ToastNotice>
      )}
      <SelectPopover
        id="declaration-room-type"
        accessibilityLabel={t('Chọn hạng phòng')}
        value={value}
        size="comfortable"
        options={[
          { value: '', label: t('Nhờ lễ tân tư vấn') },
          ...(options.data?.roomTypes ?? []).map((room) => ({
            value: room.id,
            label: room.name,
            description: [
              room.availableCount == null
                ? t('Lễ tân xác nhận số phòng trống')
                : room.availableCount === 0
                  ? t('Hết phòng trong thời gian này')
                  : countLabel(room.availableCount),
              t('Tối đa {0} người lớn · {1} trẻ em', room.maxAdult, room.maxChildren),
            ].join(' · '),
            disabled: room.availableCount === 0,
          })),
        ]}
        onValueChange={(next) => {
          setUnavailable(null);
          onChange(next);
        }}
      />
      {options.data && !options.data.roomTypes.length && (
        <Text muted>{t('Khách sạn chưa công bố hạng phòng. Lễ tân sẽ tư vấn cho bạn.')}</Text>
      )}
      {options.data && (
        <Text variant="caption" muted>
          {t('Số lượng có thể thay đổi. Chọn hạng phòng chưa phải đặt phòng hay giữ phòng.')}
        </Text>
      )}
    </YStack>
  );
}
