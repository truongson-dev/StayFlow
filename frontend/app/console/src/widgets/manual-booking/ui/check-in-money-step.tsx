import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailedState, Text, XStack, YStack } from '@di/ui';
import { useReducedMotion } from '@di/ui/desktop.web';
import { chargesBeyondRoom, folioQueryOptions, type Folio } from '@repo/entities/folio';
import type { CheckInStayDependencies } from '@repo/features/check-in-stay';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { CheckInStepHeading } from './check-in-step-parts';

/** What the total on this screen really holds. */
const totalLabel = (folio: Folio) => {
  const vat = folio.vat > 0;
  if (chargesBeyondRoom(folio)) return vat ? 'Tiền phòng, VAT và các khoản khác' : 'Tiền phòng và các khoản khác';
  return vat ? 'Tiền phòng và VAT' : 'Tiền phòng';
};

/** Step 3: how the guest's money stands. Read-only: money is collected elsewhere and never blocks the check-in. */
export function CheckInMoneyStep({
  dependencies: d,
  bookingId,
  roomCount,
  canRead,
  children,
}: {
  dependencies: CheckInStayDependencies;
  bookingId: string;
  /** Rooms the booking's money covers, whichever folios hold it. */
  roomCount: number;
  canRead: boolean;
  /** The decisions this step also holds: how a group pays and the early check-in surcharge. */
  children?: ReactNode;
}) {
  const { t, intl } = useConsoleText();
  const reduced = useReducedMotion();
  const folio = useQuery({
    ...folioQueryOptions(d.client, d.sessionScope, d.accommodationId, bookingId),
    enabled: canRead,
  });
  const money = (amount: number) => formatMoney(amount, intl);
  const data = folio.data;
  // Refunds lower what was received, so this is the part of the total already covered, whatever the payments were.
  const received = data ? data.total - data.balance : 0;
  const share =
    data && data.total > 0 ? Math.round((Math.min(Math.max(received, 0), data.total) / data.total) * 100) : 0;
  const row = (label: string, value: string, top: boolean) => (
    <XStack
      justifyContent="space-between"
      gap={12}
      paddingVertical={10}
      borderTopWidth={top ? 1 : 0}
      borderColor="$desktopDivider"
    >
      <Text muted>{label}</Text>
      <Text>{value}</Text>
    </XStack>
  );
  return (
    <YStack gap={16} minWidth={0}>
      <CheckInStepHeading title={t('Tiền của khách')} />
      {!canRead && <Text muted>{t('Bạn chưa có quyền xem tiền của đặt phòng. Vẫn giao phòng được bình thường.')}</Text>}
      {folio.isLoading && <Text>{t('Đang tải…')}</Text>}
      {folio.isError && !data && (
        <LoadFailedState
          message={t('Chưa tải được tiền của khách. Vẫn giao phòng được bình thường.')}
          onRetry={() => void folio.refetch()}
        />
      )}
      {data && (
        <YStack minWidth={0}>
          {row(t(totalLabel(data)), money(data.total), false)}
          {row(t('Khách đã cọc'), money(received), true)}
          <XStack
            justifyContent="space-between"
            gap={12}
            paddingVertical={10}
            borderTopWidth={1}
            borderColor="$desktopDivider"
          >
            <Text fontWeight="700">{t('Còn lại')}</Text>
            <Text fontSize={18} lineHeight={24} fontWeight="700" color="$actionTextThemed">
              {money(Math.max(data.balance, 0))}
            </Text>
          </XStack>
          <YStack gap={6} paddingTop={4}>
            <XStack justifyContent="space-between" gap={12}>
              <Text fontSize={12} lineHeight={16} fontWeight="600" color="$actionTextThemed">
                {t('Đã cọc')}
              </Text>
              <Text fontSize={12} lineHeight={16} muted>
                {t('Còn lại')}
              </Text>
            </XStack>
            <XStack
              role="progressbar"
              aria-label={t('Phần tiền khách đã cọc')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={share}
              height={10}
              borderRadius={5}
              overflow="hidden"
              backgroundColor="$subtle"
            >
              <YStack
                height={10}
                borderRadius={5}
                width={`${share}%`}
                backgroundColor="$primary"
                transition={reduced ? null : 'slow'}
                animateOnly={['width']}
                enterStyle={reduced ? undefined : { width: '0%' }}
              />
            </XStack>
            <Text muted fontSize={13} lineHeight={18} paddingTop={4}>
              {data.balance > 0
                ? t('Khách trả phần còn lại khi trả phòng.')
                : data.balance < 0
                  ? t('Khách đã trả dư {0}.', money(-data.balance))
                  : t('Khách đã trả đủ.')}
            </Text>
            {roomCount > 1 && (
              <Text muted fontSize={13} lineHeight={18}>
                {t('Số tiền tính cho cả {0} phòng của đặt phòng.', roomCount)}
              </Text>
            )}
          </YStack>
        </YStack>
      )}
      {children}
    </YStack>
  );
}
