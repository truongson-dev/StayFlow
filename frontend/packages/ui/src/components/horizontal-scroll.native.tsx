import { ScrollView, XStack } from 'tamagui';
import type { HorizontalScrollProps } from './horizontal-scroll.types';

export function HorizontalScroll({ label, children }: HorizontalScrollProps) {
  return (
    <ScrollView horizontal accessibilityLabel={label} flexShrink={0}>
      <XStack gap={8} paddingVertical={4}>
        {children}
      </XStack>
    </ScrollView>
  );
}
