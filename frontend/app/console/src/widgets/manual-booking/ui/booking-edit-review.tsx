import {
  ArrowRight,
  Bed,
  CalendarClock,
  CheckCircle,
  Clipboard,
  Info,
  Minus,
  Plus,
  Text,
  UserRound,
  XStack,
  YStack,
} from '@di/ui';
import type { BookingEditPreview } from '@repo/features/update-booking';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** The review separates the financial result from the stay facts; amounts are supplied by the backend. */
export function BookingEditReview({
  quote,
  booker,
  staying,
  checkIn,
  checkOut,
  rooms,
  note,
}: {
  quote: BookingEditPreview | null;
  booker: string;
  staying?: string;
  checkIn: string;
  checkOut: string;
  rooms: string;
  note: string;
}) {
  const { t, intl } = useConsoleText();
  const money = (amount: number) => formatMoney(amount, intl);
  const BalanceIcon = quote && quote.balance > 0 ? Plus : quote && quote.balance < 0 ? Minus : CheckCircle;
  return (
    <YStack gap={20}>
      {quote && (
        <YStack gap={16}>
          <XStack gap={10} alignItems="center">
            <Clipboard size={19} color="$actionTextThemed" />
            <Text fontWeight="700">{t('Tổng thanh toán sau thay đổi')}</Text>
          </XStack>
          <YStack padding={16} gap={16} borderRadius="$lg" backgroundColor="$desktopSurfaceSubtle">
            <XStack gap={12} alignItems="center">
              <YStack flex={1} minWidth={0} gap={6}>
                <Text muted fontSize={13}>
                  {t('Tổng hiện tại')}
                </Text>
                <Text fontSize={17} fontWeight="600" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {money(quote.currentTotal)}
                </Text>
              </YStack>
              <ArrowRight size={18} color="$muted" />
              <YStack flex={1} minWidth={0} gap={6} alignItems="flex-end">
                <Text muted fontSize={13}>
                  {t('Tổng mới')}
                </Text>
                <Text
                  fontSize={20}
                  fontWeight="700"
                  color="$actionTextThemed"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {money(quote.proposedTotal)}
                </Text>
              </YStack>
            </XStack>
            <XStack justifyContent="space-between" gap={12}>
              <Text muted fontSize={13}>
                {t('Đã thu')}
              </Text>
              <Text fontWeight="600" fontSize={14}>
                {money(quote.paid)}
              </Text>
            </XStack>
            <XStack justifyContent="space-between" gap={12}>
              <Text muted fontSize={13}>
                {t('Thuế GTGT trong tổng mới')}
              </Text>
              <Text fontSize={14}>{money(quote.vat)}</Text>
            </XStack>
          </YStack>
          <YStack
            padding={18}
            gap={8}
            borderRadius="$lg"
            backgroundColor={
              quote.balance < 0
                ? '$operationsWarningSurfaceThemed'
                : quote.balance > 0
                  ? '$primary'
                  : '$operationsSuccessSurfaceThemed'
            }
          >
            <XStack gap={10} alignItems="center">
              <BalanceIcon
                size={18}
                color={
                  quote.balance > 0
                    ? '$primaryForeground'
                    : quote.balance < 0
                      ? '$operationsWarningTextThemed'
                      : '$operationsSuccessTextThemed'
                }
              />
              <Text
                fontWeight="600"
                fontSize={14}
                color={
                  quote.balance > 0
                    ? '$primaryForeground'
                    : quote.balance < 0
                      ? '$operationsWarningTextThemed'
                      : '$operationsSuccessTextThemed'
                }
              >
                {t(quote.balance < 0 ? 'Khoản dư cần xử lý' : quote.balance > 0 ? 'Cần thu thêm' : 'Đã thanh toán đủ')}
              </Text>
            </XStack>
            <Text
              fontSize={30}
              lineHeight={36}
              fontWeight="700"
              color={
                quote.balance > 0
                  ? '$primaryForeground'
                  : quote.balance < 0
                    ? '$operationsWarningTextThemed'
                    : '$operationsSuccessTextThemed'
              }
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {money(Math.abs(quote.balance))}
            </Text>
          </YStack>
          <XStack gap={8} alignItems="flex-start">
            <Info size={16} color="$muted" />
            <Text muted fontSize={12} lineHeight={18} flex={1}>
              {t('Thu thêm hoặc hoàn tiền là thao tác riêng, không tự thực hiện khi lưu.')}
            </Text>
          </XStack>
        </YStack>
      )}
      <YStack gap={14}>
        <XStack gap={10} alignItems="center">
          <CalendarClock size={19} color="$actionTextThemed" />
          <Text fontWeight="700">{t('Thông tin lưu trú sau thay đổi')}</Text>
        </XStack>
        <YStack padding={16} gap={16} borderRadius="$lg" backgroundColor="$desktopSurfaceSubtle">
          <XStack gap={12} alignItems="flex-start">
            <UserRound size={18} color="$muted" />
            <YStack gap={4} flex={1}>
              <Text muted fontSize={12}>
                {t('Người đặt')}
              </Text>
              <Text fontWeight="600" fontSize={14}>
                {booker || '—'}
              </Text>
            </YStack>
          </XStack>
          {staying && (
            <XStack gap={12} alignItems="flex-start">
              <UserRound size={18} color="$muted" />
              <YStack gap={4} flex={1}>
                <Text muted fontSize={12}>
                  {t('Người lưu trú')}
                </Text>
                <Text fontWeight="600" fontSize={14}>
                  {staying}
                </Text>
              </YStack>
            </XStack>
          )}
          <XStack gap={16}>
            <YStack flex={1} gap={4}>
              <Text muted fontSize={12}>
                {t('Nhận phòng')}
              </Text>
              <Text fontWeight="600" fontSize={14}>
                {checkIn}
              </Text>
            </YStack>
            <YStack flex={1} gap={4}>
              <Text muted fontSize={12}>
                {t('Trả phòng')}
              </Text>
              <Text fontWeight="600" fontSize={14}>
                {checkOut}
              </Text>
            </YStack>
          </XStack>
          <XStack gap={12} alignItems="flex-start">
            <Bed size={18} color="$muted" />
            <YStack gap={4} flex={1}>
              <Text muted fontSize={12}>
                {t('Phòng')}
              </Text>
              <Text fontWeight="600" fontSize={14}>
                {rooms}
              </Text>
            </YStack>
          </XStack>
          {note && (
            <YStack gap={4}>
              <Text muted fontSize={12}>
                {t('Ghi chú')}
              </Text>
              <Text fontSize={14}>{note}</Text>
            </YStack>
          )}
        </YStack>
      </YStack>
    </YStack>
  );
}
