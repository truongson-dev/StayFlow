import { Text, XStack, YStack } from '@di/ui';
import { overdueStayLines, type OverdueStayInput } from '@repo/entities/booking';
import { formatBusinessDate, formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { formatDayTime } from '@/shared/lib';

/**
 * A stay left on past its check-out: the nights slept (each at the price of its date), the late hours after them and
 * the total, shown before the desk confirms the checkout. A missing amount (no `billing.folio.read`) leaves only the
 * nights. [waived] is the desk's "Miễn phụ thu" choice, which leaves the surcharge out of the total.
 */
export function CheckoutOverdue({
  overdue,
  roomCode,
  waived,
  timeZone,
}: {
  overdue: OverdueStayInput;
  roomCode?: string | null;
  waived: boolean;
  timeZone: string;
}) {
  const { t, intl } = useConsoleText();
  const lines = overdueStayLines(overdue, waived);
  const money = (amount: number | null) =>
    amount === null ? null : <Text fontWeight="600">{formatMoney(amount, intl)}</Text>;
  const duration = lines.late
    ? lines.late.hours === 0
      ? t('{0} phút', lines.late.minutes)
      : lines.late.minutes === 0
        ? t('{0} giờ', lines.late.hours)
        : t('{0} giờ {1} phút', lines.late.hours, lines.late.minutes)
    : '';
  return (
    <YStack gap={8}>
      <Text fontWeight="700">
        {roomCode ? t('Ở quá giờ trả phòng · phòng {0}', roomCode) : t('Ở quá giờ trả phòng')}
      </Text>
      <Text muted fontSize={13}>
        {t(
          'Dự kiến trả {0}. Khách đi {1}.',
          formatDayTime(overdue.scheduledCheckOut, intl, timeZone),
          formatDayTime(overdue.departureAt, intl, timeZone),
        )}
      </Text>
      {lines.nights.map((night) => (
        <XStack key={night.date} gap={12} justifyContent="space-between">
          <Text>{t('Tiền phòng {0} · 1 đêm', formatBusinessDate(night.date, intl, false))}</Text>
          {money(night.amount)}
        </XStack>
      ))}
      {lines.late && (
        <XStack gap={12} justifyContent="space-between">
          <Text>{t('Phụ thu trả muộn · {0}', duration)}</Text>
          {money(lines.late.amount)}
        </XStack>
      )}
      {lines.total !== null && (
        <XStack gap={12} justifyContent="space-between" borderTopWidth={1} borderColor="$borderColor" paddingTop={8}>
          <Text fontWeight="700">{t('Tổng ở quá giờ')}</Text>
          <Text fontWeight="700">{formatMoney(lines.total, intl)}</Text>
        </XStack>
      )}
    </YStack>
  );
}
