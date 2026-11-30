import { useEffect, useState } from 'react';
import { XStack, YStack } from 'tamagui';
import { LayoutDashboard } from '../icons';
import { useUiText } from '../i18n';
import { trendScale } from '../lib/chart-scene';
import { ChartLegendItem } from './chart-legend';
import type { TrendChartProps } from './chart.types';
import { Text } from './typography';
import { useReducedMotion } from './use-reduced-motion';

const axisWidth = 28;
const formattedAxisWidth = 56;
const axisGap = 8;
const value = (values: Readonly<Record<string, number>>, key: string) => Math.max(0, values[key] ?? 0);

/**
 * Stacked bars for a short range, drawn with flex boxes: bar heights are shares of the plot and
 * each series takes a flex share of its bar. With no points it renders an explicit empty state;
 * no data is invented.
 */
export function TrendChart({
  label,
  series,
  points,
  emptyTitle,
  emptyMessage,
  height = 180,
  formatValue,
}: TrendChartProps) {
  const t = useUiText();
  const reduced = useReducedMotion();
  const [grown, setGrown] = useState(reduced);
  useEffect(() => {
    if (reduced) return setGrown(true);
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  if (!points.length) {
    return (
      <YStack
        role="status"
        flex={1}
        minHeight={220}
        padding={24}
        gap={6}
        alignItems="center"
        justifyContent="center"
        borderWidth={1}
        borderStyle="dashed"
        borderColor="$desktopEmptyBorder"
        borderRadius={12}
        backgroundColor="$desktopSurfaceSubtle"
      >
        <YStack
          width={44}
          height={44}
          marginBottom={6}
          borderRadius={12}
          alignItems="center"
          justifyContent="center"
          backgroundColor="$subtle"
        >
          <LayoutDashboard size={22} color="$primary" />
        </YStack>
        <Text fontWeight="600" textAlign="center">
          {emptyTitle ?? t('Chưa có dữ liệu')}
        </Text>
        <Text muted fontSize={13} lineHeight={20} maxWidth={320} textAlign="center">
          {emptyMessage}
        </Text>
      </YStack>
    );
  }

  const totals = points.map((point) => series.reduce((sum, item) => sum + value(point.values, item.key), 0));
  const { max, ticks } = trendScale(totals);
  const format = formatValue ?? String;
  const axis = formatValue ? formattedAxisWidth : axisWidth;
  return (
    <YStack gap={12} minWidth={0}>
      <XStack height={height} gap={axisGap}>
        <YStack width={axis} justifyContent="space-between" aria-hidden>
          {ticks.map((tick, index) => (
            <Text key={index} muted fontSize={11} lineHeight={14} textAlign="right" numberOfLines={1}>
              {format(tick)}
            </Text>
          ))}
        </YStack>
        <XStack
          role="img"
          aria-label={label}
          flex={1}
          alignItems="flex-end"
          justifyContent="space-around"
          gap={8}
          borderLeftWidth={1}
          borderBottomWidth={1}
          borderColor="$desktopBorder"
        >
          {points.map((point, index) => (
            <YStack
              key={point.key}
              aria-label={`${point.label}: ${series
                .map((item) => `${item.label} ${format(value(point.values, item.key))}`)
                .join(', ')}`}
              width={22}
              height={`${((totals[index] ?? 0) / max) * 100}%`}
              flexDirection="column-reverse"
              borderTopLeftRadius={6}
              borderTopRightRadius={6}
              overflow="hidden"
              transformOrigin="bottom"
              scaleY={grown ? 1 : 0}
              transition={reduced ? null : 'slow'}
              animateOnly={['transform']}
            >
              {series.map((item) => {
                const amount = value(point.values, item.key);
                return amount > 0 ? (
                  <YStack key={item.key} flexGrow={amount} flexShrink={1} flexBasis={0} backgroundColor={item.color} />
                ) : null;
              })}
            </YStack>
          ))}
        </XStack>
      </XStack>
      <XStack justifyContent="space-around" gap={8} paddingLeft={axis + axisGap} aria-hidden>
        {points.map((point) => (
          <Text key={point.key} muted fontSize={11} lineHeight={14} flex={1} textAlign="center" numberOfLines={1}>
            {point.label}
          </Text>
        ))}
      </XStack>
      <XStack justifyContent="center" gap={16} flexWrap="wrap">
        {series.map((item) => (
          <ChartLegendItem key={item.key} color={item.color} label={item.label} />
        ))}
      </XStack>
    </YStack>
  );
}
