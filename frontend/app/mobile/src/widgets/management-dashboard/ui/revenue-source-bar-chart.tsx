import { Stack, Text, XStack, YStack } from '@di/ui';
import { formatMoney } from '@repo/shared/lib';
import { useMobileText } from '../../../shared/lib';
import type { RevenueSourceSummary } from './revenue-source';

export interface RevenueSourceBarChartProps {
  rows: readonly RevenueSourceSummary[];
  walkinTotal: number;
  directTotal: number;
}

export function RevenueSourceBarChart({ walkinTotal, directTotal }: RevenueSourceBarChartProps) {
  const { t, dateLocale } = useMobileText();

  const maxVal = Math.max(1, walkinTotal, directTotal);

  const items = [
    {
      key: 'WALKIN',
      label: t('Khách vãng lai'),
      value: walkinTotal,
    },
    {
      key: 'DIRECT',
      label: t('Đặt trực tiếp'),
      value: directTotal,
    },
  ];

  return (
    <YStack gap={16} width="100%">
      {items.map((item) => {
        const ratio = maxVal > 0 ? item.value / maxVal : 0;
        const barPercent = Math.max(item.value > 0 ? 3 : 0, Math.min(100, Math.round(ratio * 100)));

        return (
          <YStack key={item.key} gap={6} width="100%">
            {/* Source Label */}
            <Text fontSize={15} lineHeight={20} fontWeight="500" color="$mobileTextPrimary">
              {item.label}
            </Text>

            {/* Horizontal Bar with Amount on the right */}
            <XStack alignItems="center" gap={16} width="100%">
              <XStack flex={1} height={18} alignItems="center">
                <Stack height={18} width={`${barPercent}%`} backgroundColor="$mobileActionLink" borderRadius={2} />
              </XStack>
              <Text fontSize={16} lineHeight={22} fontWeight="500" color="$mobileTextPrimary" textAlign="right">
                {formatMoney(item.value, dateLocale)}
              </Text>
            </XStack>
          </YStack>
        );
      })}
    </YStack>
  );
}

// Backward compatibility alias
export const RevenueSourceLineChart = RevenueSourceBarChart;
