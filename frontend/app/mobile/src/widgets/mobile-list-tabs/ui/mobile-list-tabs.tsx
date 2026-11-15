import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  InteractionRow,
  Stack,
  SvgAsset,
  Text,
  XStack,
  useApplicationColor,
  type TabItem,
} from '../../../shared/mobile-ui';

import { liquidTabPressStyle, liquidTabSurfaceAsset } from './liquid-tab-surface';

const liquidShoulder = 24;
const liquidEdgeInset = 8;
// The selected surface's shoulders reach into the neighbouring tabs; keeping their names this far in stops the white
// shoulder from swallowing white text on narrow phones.
const liquidContentInset = 16;
const liquidShapeHeight = 44;

type MobileListTabsProps = {
  items: readonly TabItem[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  appearance?: 'underline' | 'liquid' | 'segmented';
  onPrimary?: boolean;
};

/** Equal-width mobile filters with visible names and a raised count beside the final word. */
export function MobileListTabs({
  items,
  value,
  onChange,
  label,
  appearance = 'liquid',
  onPrimary = false,
}: MobileListTabsProps) {
  if (appearance === 'liquid') {
    return <LiquidMobileListTabs items={items} value={value} onChange={onChange} label={label} onPrimary={onPrimary} />;
  }
  if (appearance === 'segmented') {
    return <SegmentedMobileListTabs items={items} value={value} onChange={onChange} label={label} />;
  }

  return (
    <XStack
      role="tablist"
      accessibilityLabel={label}
      width="100%"
      height={48}
      minHeight={48}
      flexShrink={0}
      backgroundColor="$surfaceWhiteThemed"
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <InteractionRow
            key={item.value}
            flexGrow={1}
            flexShrink={1}
            flexBasis={0}
            minWidth={0}
            height={48}
            minHeight={48}
            borderWidth={0}
            borderRadius={0}
            paddingHorizontal={6}
            paddingVertical={0}
            flexDirection="column"
            gap={0}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(item.value)}
          >
            <XStack flex={1} minWidth={0} maxWidth="100%" gap={2} alignItems="center" justifyContent="center">
              <Text
                flexShrink={1}
                minWidth={0}
                numberOfLines={1}
                fontSize={14}
                lineHeight={20}
                fontWeight={selected ? 'bold' : '500'}
                color={selected ? '$primary' : '$mobileTextSecondary'}
                $theme-dark={{ color: '$surfaceWhite' }}
              >
                {item.short ?? item.label}
              </Text>
              {typeof item.count === 'number' && item.count > 0 && (
                <Stack
                  width={item.count > 9 ? undefined : 18}
                  minWidth={18}
                  height={18}
                  paddingHorizontal={item.count > 9 ? 4 : 0}
                  marginTop={-14}
                  borderRadius={999}
                  backgroundColor="$primary"
                  opacity={selected ? 1 : 0.6}
                  alignItems="center"
                  justifyContent="center"
                  flexShrink={0}
                >
                  <Text fontSize={10} lineHeight={12} fontWeight="bold" color="$primaryForeground" textAlign="center">
                    {item.count > 99 ? '99+' : item.count}
                  </Text>
                </Stack>
              )}
            </XStack>
            <Stack
              width="100%"
              height={2}
              flexShrink={0}
              backgroundColor={selected ? '$primary' : 'transparent'}
              aria-hidden
            />
          </InteractionRow>
        );
      })}
    </XStack>
  );
}

export function LiquidMobileListTabs({ items, value, onChange, label, onPrimary = false }: MobileListTabsProps) {
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const selectedSurface = useApplicationColor('surfaceWhiteThemed');
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  const innerWidth = Math.max(0, width - liquidEdgeInset * 2);
  const segmentWidth = items.length > 0 && innerWidth > 0 ? innerWidth / items.length : 0;
  const shapeWidth = segmentWidth > 0 ? segmentWidth + liquidShoulder * 2 : 0;
  const shapeX = segmentWidth > 0 ? liquidEdgeInset + selectedIndex * segmentWidth - liquidShoulder : 0;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, []);

  return (
    <XStack
      role="tablist"
      aria-label={label}
      width="100%"
      height={liquidShapeHeight}
      position="relative"
      overflow="hidden"
      paddingHorizontal={liquidEdgeInset}
      backgroundColor={onPrimary ? 'transparent' : '$primary'}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {segmentWidth > 0 ? (
        <Stack
          aria-hidden
          position="absolute"
          left={0}
          bottom={-1}
          width={shapeWidth}
          height={liquidShapeHeight}
          backgroundColor="transparent"
          x={shapeX}
          transition={reduceMotion ? undefined : 'medium'}
          animateOnly={['transform']}
        >
          <SvgAsset
            asset={liquidTabSurfaceAsset(shapeWidth, liquidShapeHeight, selectedSurface, liquidShoulder)}
            width={shapeWidth}
            height={liquidShapeHeight}
          />
        </Stack>
      ) : null}

      {items.map((item) => {
        const active = item.value === value;
        return (
          <InteractionRow
            key={item.value}
            role="tab"
            aria-selected={active}
            aria-label={item.label}
            flex={1}
            height={liquidShapeHeight}
            minHeight={liquidShapeHeight}
            justifyContent="center"
            alignItems="center"
            backgroundColor="transparent"
            borderRadius={0}
            zIndex={1}
            paddingHorizontal={liquidContentInset}
            onPress={() => onChange(item.value)}
            pressStyle={liquidTabPressStyle}
          >
            <XStack maxWidth="100%" alignItems="center" justifyContent="center" gap="$1.5">
              <Text
                flexShrink={1}
                minWidth={0}
                color={active ? '$primary' : '$primaryForeground'}
                $theme-dark={{ color: '$surfaceWhite' }}
                fontSize="$3"
                fontWeight={active ? '700' : '600'}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {item.short ?? item.label}
              </Text>
              {typeof item.count === 'number' && item.count > 0 ? (
                <Stack
                  flexShrink={0}
                  width={item.count > 9 ? undefined : 18}
                  minWidth={18}
                  height={18}
                  borderRadius={999}
                  paddingHorizontal={item.count > 9 ? 5 : 0}
                  alignItems="center"
                  justifyContent="center"
                  backgroundColor={active ? '$primary' : '$surfaceWhiteThemed'}
                >
                  <Text
                    color={active ? '$primaryForeground' : '$primary'}
                    $theme-dark={{ color: '$surfaceWhite' }}
                    fontSize={10}
                    fontWeight="700"
                    lineHeight={12}
                    textAlign="center"
                  >
                    {item.count > 99 ? '99+' : item.count}
                  </Text>
                </Stack>
              ) : null}
            </XStack>
          </InteractionRow>
        );
      })}
    </XStack>
  );
}

/** A rounded grey track on a white page whose selected tab is a filled primary pill. */
function SegmentedMobileListTabs({ items, value, onChange, label }: Omit<MobileListTabsProps, 'appearance'>) {
  return (
    <Stack flexShrink={0} paddingHorizontal="$lg" paddingVertical={8} backgroundColor="$surfaceWhiteThemed">
      <XStack
        role="tablist"
        accessibilityLabel={label}
        padding={4}
        gap={4}
        borderRadius={999}
        backgroundColor="$operationsSurfaceSubtleThemed"
      >
        {items.map((item) => {
          const selected = item.value === value;
          return (
            <InteractionRow
              key={item.value}
              flexGrow={1}
              flexShrink={1}
              flexBasis={0}
              minWidth={0}
              height={36}
              minHeight={36}
              paddingHorizontal={8}
              paddingVertical={0}
              gap={6}
              justifyContent="center"
              borderWidth={0}
              borderRadius={999}
              backgroundColor={selected ? '$primary' : 'transparent'}
              pressStyle={{ backgroundColor: selected ? '$primary' : 'transparent', opacity: 0.82 }}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected }}
              onPress={() => onChange(item.value)}
            >
              <Text
                flexShrink={1}
                minWidth={0}
                numberOfLines={1}
                fontSize={14}
                lineHeight={20}
                fontWeight={selected ? 'bold' : '600'}
                color={selected ? '$primaryForeground' : '$mobileTextPrimary'}
              >
                {item.short ?? item.label}
              </Text>
              {typeof item.count === 'number' && item.count > 0 && (
                <Stack
                  width={item.count > 9 ? undefined : 18}
                  minWidth={18}
                  height={18}
                  paddingHorizontal={item.count > 9 ? 5 : 0}
                  borderRadius={999}
                  backgroundColor={selected ? '$surfaceWhiteThemed' : '$primary'}
                  alignItems="center"
                  justifyContent="center"
                  flexShrink={0}
                >
                  <Text
                    fontSize={10}
                    lineHeight={12}
                    fontWeight="bold"
                    color={selected ? '$primary' : '$primaryForeground'}
                    textAlign="center"
                  >
                    {item.count > 99 ? '99+' : item.count}
                  </Text>
                </Stack>
              )}
            </InteractionRow>
          );
        })}
      </XStack>
    </Stack>
  );
}
