import type { ReactNode } from 'react';
import { XStack, YStack } from 'tamagui';
import { useUiText } from '../i18n';
import { sharePercent } from '../lib/chart-scene';
import { ChartLegendItem } from './chart-legend';
import type { DonutChartProps } from './chart.types';
import { Text } from './typography';

/** Figure beside its legend; the legend drops below the figure on compact widths. */
export function DonutChartFrame({
  slices,
  emptyLabel,
  size,
  figure,
}: Pick<DonutChartProps, 'slices' | 'emptyLabel'> & { size: number; figure: ReactNode }) {
  const t = useUiText();
  const sum = slices.reduce((total, slice) => total + Math.max(0, slice.value), 0);
  return (
    <XStack alignItems="center" gap={24} minWidth={0} $compact={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <YStack width={size} height={size} flexShrink={0} alignSelf="center">
        {figure}
      </YStack>
      <YStack flexGrow={1} flexShrink={1} minWidth={0} gap={10} role="list">
        {slices.length === 0 && (
          <Text muted fontSize={13} lineHeight={18}>
            {emptyLabel ?? t('Chưa có dữ liệu')}
          </Text>
        )}
        {slices.map((slice) => {
          const share = sharePercent(slice.value, sum);
          return (
            <YStack key={slice.key} role="listitem">
              <ChartLegendItem
                color={slice.color}
                label={slice.label}
                count={slice.value}
                share={share === null ? '—' : `${share}%`}
              />
            </YStack>
          );
        })}
      </YStack>
    </XStack>
  );
}
