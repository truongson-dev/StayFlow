import { Fragment } from 'react';
import { Calendar, Card, ChevronRight, ContentActionCard, Stack, Text, XStack } from '@di/ui';
import { useMobileText } from '../../../shared/lib';
import { SummaryMoney } from './summary-money';
import { CashDirectionIcon } from './cash-direction-icon';

/** The same accounting-day summary serves mobile Home and the cash book; callers format their amounts. */
export function DailyCashSummaryCard({
  receivedValue,
  paidValue,
  accountingDate,
  netValue,
  onPress,
}: {
  receivedValue: string;
  paidValue: string;
  accountingDate: string;
  netValue?: string;
  onPress?: () => void;
}) {
  const { t } = useMobileText();
  // Named bold preserves the native weight; the current font-face map resolves numeric 700 to medium.
  const content = (
    <Stack flex={1} minWidth={0} padding={16} gap={16}>
      <XStack gap={8} alignItems="center">
        <Text flex={1} fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {t('Thu chi trong ngày')}
        </Text>
        {onPress && <ChevronRight size={16} color="$mobileTextSecondary" />}
      </XStack>
      <XStack gap={12}>
        {[
          {
            label: t('Đã thu'),
            value: receivedValue,
            direction: 'IN' as const,
          },
          {
            label: t('Đã chi'),
            value: paidValue,
            direction: 'OUT' as const,
          },
        ].map(({ label, value, direction }, index) => (
          <Fragment key={label}>
            <Stack flex={1} flexBasis={0} minWidth={0} gap={6}>
              <XStack alignItems="center" gap={6} minHeight={20}>
                <CashDirectionIcon direction={direction} />
                <Text
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="400"
                  includeFontPadding={false}
                  textAlignVertical="center"
                  color="$mobileTextSecondary"
                >
                  {label}
                </Text>
              </XStack>
              <SummaryMoney value={value} />
            </Stack>
            {index === 0 && <Stack width={1} height={32} alignSelf="center" backgroundColor="$mobileBorderMuted" />}
          </Fragment>
        ))}
      </XStack>
      {netValue !== undefined && (
        <XStack gap={12} alignItems="baseline" justifyContent="space-between">
          <Text flex={1} fontSize={14} lineHeight={20} color="$mobileTextSecondary">
            {t('Thực thu:')}
          </Text>
          <Stack flexShrink={1} alignItems="flex-end">
            <SummaryMoney value={netValue} fontSize={16} />
          </Stack>
        </XStack>
      )}
      <XStack gap={6} alignItems="center" flexWrap="wrap">
        <Calendar size={14} color="$mobileTextSecondary" />
        <Text fontSize={12} lineHeight={18} color="$mobileTextSecondary">
          {t('Ngày kế toán:')}
        </Text>
        <Text fontSize={12} lineHeight={18} fontWeight="500" color="$mobileTextPrimary">
          {accountingDate}
        </Text>
      </XStack>
    </Stack>
  );
  return (
    <Card
      padding={0}
      borderRadius={16}
      borderWidth={0}
      backgroundColor="$surfaceWhiteThemed"
      shadowColor="$shadowColor"
      shadowOpacity={0.7}
      shadowOffset={{ width: 0, height: 3 }}
      shadowRadius={8}
      elevation={3}
      overflow="visible"
    >
      {onPress ? (
        <ContentActionCard appearance="plain" accessibilityLabel={t('Thu chi trong ngày')} onPress={onPress}>
          {content}
        </ContentActionCard>
      ) : (
        content
      )}
    </Card>
  );
}
