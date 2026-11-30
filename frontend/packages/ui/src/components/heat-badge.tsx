import { YStack, type ColorTokens } from 'tamagui';
import { heatAlpha } from '../lib/heat-paint';
import { useBpmnMapPalette } from './bpmn-map-palette';
import type { HeatBadgeProps } from './heat-strip.types';
import { Text } from './typography';

/**
 * A step's circle carrying its heat, the same paint as the diagrams: its icon, or its number when it has none. A step
 * the heat cannot judge keeps a quiet brand tint. The glow is two soft rings in the layout, so it never overlaps.
 */
export function HeatBadge({ number, icon: Icon, tone, size = 40, glow = false }: HeatBadgeProps) {
  const palette = useBpmnMapPalette();
  const paint = tone ? palette.tones[tone] : (palette.calm ?? { fill: palette.surface, stroke: palette.border });
  const ink = tone ? paint.stroke : palette.primary;
  const circle = (
    <YStack
      width={size}
      height={size}
      flexShrink={0}
      borderRadius={size}
      borderWidth={size >= 32 ? 3 : 2}
      borderColor={paint.stroke}
      backgroundColor={Icon ? palette.surface : paint.fill}
      alignItems="center"
      justifyContent="center"
      aria-hidden
    >
      {Icon ? (
        <Icon size={Math.round(size * 0.46)} color={ink as ColorTokens} />
      ) : (
        <Text fontSize={size >= 32 ? 14 : 12} lineHeight={size >= 32 ? 18 : 16} fontWeight="700" color={ink}>
          {number}
        </Text>
      )}
    </YStack>
  );
  if (!glow) return circle;
  const ring = heatRing(size);
  // Hot steps glow a little more than calm ones, so the eye lands on them first without anything flashing.
  const strength = tone === 'danger' ? 1.4 : tone ? 1 : 0.7;
  return (
    <YStack
      padding={ring}
      borderRadius={size * 2}
      backgroundColor={heatAlpha(paint.stroke, 0.1 * strength)}
      flexShrink={0}
      aria-hidden
    >
      <YStack padding={ring / 2} borderRadius={size * 2} backgroundColor={heatAlpha(paint.stroke, 0.16 * strength)}>
        {circle}
      </YStack>
    </YStack>
  );
}

/** Width of the outer glow ring; the inner ring is half of it. */
export function heatRing(size: number): number {
  return Math.round(size * 0.14);
}
