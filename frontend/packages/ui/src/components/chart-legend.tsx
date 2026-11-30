import type { ColorTokens } from 'tamagui';
import { XStack, YStack } from 'tamagui';
import { Text } from './typography';

/** Legend row: swatch, label and optional trailing figures. */
export function ChartLegendItem({
  color,
  label,
  count,
  share,
}: {
  color: ColorTokens;
  label: string;
  count?: number;
  share?: string;
}) {
  return (
    <XStack alignItems="center" gap={10} minWidth={0}>
      <YStack width={10} height={10} borderRadius={3} backgroundColor={color} flexShrink={0} />
      <Text flexGrow={1} flexShrink={1} minWidth={0} fontSize={13} lineHeight={18}>
        {label}
      </Text>
      {count !== undefined && (
        <Text fontSize={13} lineHeight={18} fontWeight="600">
          {count}
        </Text>
      )}
      {share !== undefined && (
        <Text muted minWidth={36} textAlign="right" fontSize={13} lineHeight={18}>
          {share}
        </Text>
      )}
    </XStack>
  );
}
