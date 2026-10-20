import { useState, type ReactNode } from 'react';
import { Tooltip, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';

/** Labelled or icon-only navigation. Callers own layout, destinations and permissions. */
export function NavigationRailItem({
  icon,
  label,
  accessibleLabel = label,
  active = false,
  count = 0,
  collapsed = false,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  accessibleLabel?: string;
  active?: boolean;
  count?: number;
  collapsed?: boolean;
  onPress: () => void;
}) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const button = (
    <Button
      intent="ghost"
      width="100%"
      height={collapsed ? 44 : 64}
      minHeight={collapsed ? 44 : 64}
      paddingHorizontal={4}
      paddingVertical={6}
      flexShrink={0}
      flexDirection="column"
      gap={4}
      borderRadius={10}
      borderWidth={0}
      aria-label={accessibleLabel}
      aria-current={active ? 'page' : undefined}
      onFocus={() => collapsed && setTooltipOpen(true)}
      onBlur={() => setTooltipOpen(false)}
      onPress={() => {
        setTooltipOpen(false);
        onPress();
      }}
    >
      {/* Reserve the icon's center independently of the unread badge, which overlaps in normal flow. */}
      <XStack width={32} height={32} flexShrink={0} alignItems="center" justifyContent="flex-start" aria-hidden>
        <YStack
          width={32}
          height={32}
          flexShrink={0}
          borderRadius={10}
          alignItems="center"
          justifyContent="center"
          backgroundColor={active ? '$primary' : 'transparent'}
        >
          {icon}
        </YStack>
        {count > 0 && (
          <YStack
            alignSelf="flex-start"
            marginLeft={collapsed ? (count < 10 ? -10 : count < 100 ? -14 : -20) : -8}
            marginTop={collapsed ? -4 : 0}
            flexShrink={0}
            minWidth={16}
            height={16}
            paddingHorizontal={collapsed ? 2 : 3}
            borderRadius="$circle"
            backgroundColor="$feedCount"
            alignItems="center"
            justifyContent="center"
          >
            <Text fontSize={10} lineHeight={14} fontWeight="700" color="$surfaceWhiteLiteral">
              {count > 99 ? '99+' : count}
            </Text>
          </YStack>
        )}
      </XStack>
      {!collapsed && (
        <Text
          fontSize={12}
          lineHeight={16}
          textAlign="center"
          fontWeight={active ? '700' : '500'}
          color={active ? '$actionTextThemed' : '$actionMutedThemed'}
        >
          {label}
        </Text>
      )}
    </Button>
  );
  return collapsed ? (
    <Tooltip
      focus={{ enabled: false }}
      open={tooltipOpen}
      onOpenChange={setTooltipOpen}
      placement="left"
      delay={{ open: 150, close: 0 }}
      offset={8}
    >
      <Tooltip.Trigger asChild aria-expanded={undefined}>
        {button}
      </Tooltip.Trigger>
      <Tooltip.Content
        paddingHorizontal={10}
        paddingVertical={6}
        borderRadius={8}
        backgroundColor="$color"
        borderWidth={0}
      >
        <Text fontSize={12} color="$background">
          {label}
        </Text>
      </Tooltip.Content>
    </Tooltip>
  ) : (
    button
  );
}
