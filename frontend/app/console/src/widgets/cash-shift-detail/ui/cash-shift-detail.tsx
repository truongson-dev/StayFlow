import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, StatusPill, Text, ToastNotice, YStack } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { RecordFields, RecordSection } from '@di/ui/record-detail.web';
import type { HttpClient } from '@repo/shared/api';
import { formatBusinessDate, formatMoney } from '@repo/shared/lib';
import { cashShiftQueryOptions } from '@repo/entities/cash-shift';
import { actorLabel, formatDateTime, requestError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/**
 * One cash shift, read only, opened by its id: unlike the history table it is found whatever its day, so an open
 * shift from an earlier month is still reachable. Opening and closing stay at the reception desk.
 */
export function CashShiftDetail({
  client,
  sessionScope,
  accommodationId,
  shiftId,
  timeZone,
  staffNames,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  shiftId: string;
  /** IANA zone of the hotel. */
  timeZone: string;
  staffNames: ReadonlyMap<string, string>;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const shift = useQuery(cashShiftQueryOptions(client, sessionScope, accommodationId, shiftId));
  const data = shift.data;
  const money = (amount: number | null) => (amount === null ? '—' : formatMoney(amount, intl));
  const time = (value: string | null) => formatDateTime(value, intl, timeZone, false);
  return (
    <DesktopOverlay size="detail" showClose title={t('Ca thu ngân')} onClose={onClose}>
      {shift.isPending && <Text muted>{t('Đang tải ca thu ngân…')}</Text>}
      {shift.isError && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void shift.refetch() }} eventKey={shift.error}>
            {message(requestError(shift.error))}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được ca thu ngân.')} onRetry={() => void shift.refetch()} />
        </>
      )}
      {data && (
        <YStack gap={20} minWidth={0}>
          <StatusPill tone={data.status === 'CLOSED' ? 'neutral' : data.overdue ? 'danger' : 'success'}>
            {data.status === 'CLOSED' ? t('Đã đóng') : data.overdue ? t('Quá ngày') : t('Đang mở')}
          </StatusPill>
          {data.status === 'OPEN' && <Text muted>{t('Lễ tân đóng ca trên Extension.')}</Text>}
          <RecordSection title={t('Thông tin ca')} inset>
            <RecordFields
              items={[
                { label: t('Ngày kế toán'), value: formatBusinessDate(data.businessDate, intl) },
                { label: t('Ca'), value: data.sequence },
                { label: t('Mở lúc'), value: time(data.openedAt) },
                { label: t('Người mở ca'), value: actorLabel(data.openedBy, staffNames, t) },
                { label: t('Đóng lúc'), value: time(data.closedAt) },
                { label: t('Người đóng ca'), value: actorLabel(data.closedBy, staffNames, t) },
              ]}
            />
          </RecordSection>
          <RecordSection title={t('Tiền mặt')} inset>
            <RecordFields
              items={[
                { label: t('Đầu ca'), value: money(data.openingCash), figure: true },
                { label: t('Thu tiền mặt'), value: money(data.cashIn), figure: true },
                { label: t('Chi tiền mặt'), value: money(data.cashOut), figure: true },
                { label: t('Dự kiến'), value: money(data.expectedCash), figure: true },
                { label: t('Thực đếm'), value: money(data.countedCash), figure: true },
                { label: t('Chênh lệch'), value: money(data.variance), figure: true },
              ]}
            />
          </RecordSection>
        </YStack>
      )}
    </DesktopOverlay>
  );
}
