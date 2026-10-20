import { useRef, useState, type ElementRef } from 'react';
import { ScrollView, XStack, YStack, type ColorTokens } from 'tamagui';
import { Text } from './typography';
import { insetFocus } from './interaction-feedback';

export interface MobileChartPoint {
  key: string;
  label: string;
  description: string;
  value: number;
}

/** Compact selectable columns. Negative values retain their own side of the zero baseline. */
export function MobileBarChart({
  points,
  formatValue,
  emptyMessage,
  compact = false,
  detailPlacement = 'above',
}: {
  points: readonly MobileChartPoint[];
  formatValue: (value: number) => string;
  emptyMessage: string;
  compact?: boolean;
  detailPlacement?: 'above' | 'below';
}) {
  const scroll = useRef<ElementRef<typeof ScrollView>>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = points.find((point) => point.key === selectedKey) ?? points.at(-1);
  if (!selected)
    return (
      <Text color="$mobileTextSecondary" fontSize={13}>
        {emptyMessage}
      </Text>
    );
  const positive = Math.max(0, ...points.map((point) => point.value));
  const negative = Math.max(0, ...points.map((point) => -point.value));
  const scale = Math.max(positive + negative, 1);
  const height = compact ? 72 : 104;
  const upper = negative ? Math.round((height * positive) / scale) : height;
  const lower = negative ? height - upper : 0;
  const scrollable = points.length > 7;
  const detail = (
    <XStack justifyContent="space-between" alignItems="baseline" gap={8} aria-live="polite">
      <Text color="$mobileTextSecondary" fontSize={12} lineHeight={17}>
        {selected.description}
      </Text>
      <Text color="$mobileActionLink" fontSize={compact ? 14 : 18} lineHeight={compact ? 19 : 24} fontWeight="600">
        {formatValue(selected.value)}
      </Text>
    </XStack>
  );
  const columns = (
    <XStack gap={4} width={scrollable ? points.length * 48 : undefined}>
      {points.map((point) => (
        <YStack
          key={point.key}
          flex={scrollable ? undefined : 1}
          width={scrollable ? 44 : undefined}
          minWidth={0}
          gap={6}
          role="button"
          tabIndex={0}
          aria-label={`${point.description}: ${formatValue(point.value)}`}
          accessibilityState={{ selected: point.key === selected.key }}
          onPress={() => setSelectedKey(point.key)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setSelectedKey(point.key);
            }
          }}
          focusVisibleStyle={insetFocus}
          pressStyle={{ opacity: 0.7 }}
        >
          <YStack
            height={upper}
            justifyContent="flex-end"
            alignItems="center"
            borderBottomWidth={0.5}
            borderColor="$mobileBorderMuted"
          >
            {point.value > 0 && (
              <YStack
                width="60%"
                maxWidth={28}
                height={(height * point.value) / scale}
                borderTopLeftRadius={3}
                borderTopRightRadius={3}
                backgroundColor="$primary"
                opacity={point.key === selected.key ? 1 : 0.22}
              />
            )}
          </YStack>
          {lower > 0 && (
            <YStack height={lower} alignItems="center" marginTop={-6}>
              {point.value < 0 && (
                <YStack
                  width="60%"
                  maxWidth={28}
                  height={(height * -point.value) / scale}
                  borderBottomLeftRadius={3}
                  borderBottomRightRadius={3}
                  backgroundColor="$primary"
                  opacity={point.key === selected.key ? 1 : 0.22}
                />
              )}
            </YStack>
          )}
          <Text
            textAlign="center"
            fontSize={11}
            lineHeight={16}
            fontWeight={point.key === selected.key ? '600' : '400'}
            color={point.key === selected.key ? '$mobileActionLink' : '$mobileTextSecondary'}
          >
            {point.label}
          </Text>
        </YStack>
      ))}
    </XStack>
  );
  return (
    <YStack gap={10}>
      {detailPlacement === 'above' && detail}
      {scrollable ? (
        <ScrollView
          ref={scroll}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          horizontal
          showsHorizontalScrollIndicator
          contentContainerStyle={{ paddingBottom: 4 }}
        >
          {columns}
        </ScrollView>
      ) : (
        columns
      )}
      {detailPlacement === 'below' && (
        <YStack borderTopWidth={0.5} borderColor="$mobileBorderMuted" paddingTop={8}>
          {detail}
        </YStack>
      )}
    </YStack>
  );
}

export interface MobileDistributionItem {
  key: string;
  label: string;
  value: number;
  color: ColorTokens;
}

/** A slim distribution with touchable legends; selected values remain visible without a tooltip overlay. */
export function MobileDistribution({
  items,
  emptyMessage,
}: {
  items: readonly MobileDistributionItem[];
  emptyMessage: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const total = items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  if (!total)
    return (
      <Text fontSize={13} color="$mobileTextSecondary">
        {emptyMessage}
      </Text>
    );
  return (
    <YStack gap={8}>
      <XStack height={8} gap={2} borderRadius={3} overflow="hidden" aria-hidden>
        {items
          .filter((item) => item.value > 0)
          .map((item) => (
            <YStack
              key={item.key}
              flex={item.value}
              backgroundColor={item.color}
              opacity={selected && selected !== item.key ? 0.3 : 1}
            />
          ))}
      </XStack>
      <XStack flexWrap="wrap" columnGap={12}>
        {items.map((item) => (
          <XStack
            key={item.key}
            minHeight={40}
            gap={5}
            alignItems="center"
            role="button"
            tabIndex={0}
            aria-label={`${item.label}: ${item.value}`}
            accessibilityState={{ selected: selected === item.key }}
            onPress={() => setSelected(selected === item.key ? null : item.key)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setSelected(selected === item.key ? null : item.key);
              }
            }}
            focusVisibleStyle={insetFocus}
            pressStyle={{ opacity: 0.7 }}
          >
            <YStack width={6} height={6} borderRadius={3} backgroundColor={item.color} />
            <Text fontSize={12} lineHeight={16} color="$mobileTextSecondary">
              {item.label}
            </Text>
            <Text
              fontSize={13}
              fontWeight="600"
              color={selected === item.key ? '$mobileActionLink' : '$mobileTextPrimary'}
            >
              {item.value}
            </Text>
          </XStack>
        ))}
      </XStack>
    </YStack>
  );
}
