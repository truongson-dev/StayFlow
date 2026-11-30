import type { ReactNode } from 'react';
import { isWeb, XStack, YStack } from 'tamagui';
import { useControlGeometry } from './control-density';
import { Button } from './button';
import { InteractionRow } from './interaction-row';
import { Text } from './typography';
import { ArrowLeft, ChevronRight } from '../icons';

/** Presentation primitives: callers supply labels, counts and actions, never API objects. */
export function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <XStack
      minWidth={22}
      height={22}
      paddingHorizontal={6}
      borderRadius="$circle"
      backgroundColor="$feedCount"
      alignItems="center"
      justifyContent="center"
    >
      <Text color="$surfaceWhiteLiteral" fontSize={13} lineHeight={18}>
        {count > 99 ? '99+' : count}
      </Text>
    </XStack>
  );
}

export function BadgedIconButton({
  icon,
  count,
  label,
  onPress,
  disabled = false,
  minWidth,
  badgePlacement = 'inline',
}: {
  icon: ReactNode;
  count?: number;
  label: string;
  onPress(): void;
  disabled?: boolean;
  /** Optional floor only; the shared button size already fits the icon slot. */
  minWidth?: number;
  badgePlacement?: 'inline' | 'corner';
}) {
  return (
    <Button
      intent="ghost"
      iconOnly={badgePlacement === 'corner'}
      {...(minWidth === undefined ? {} : { minWidth })}
      disabled={disabled}
      flexShrink={0}
      aria-label={label}
      onPress={onPress}
    >
      {/* Reserve the corner overlap inside the icon button, including the widest 99+ badge. */}
      <XStack
        alignItems="center"
        width={badgePlacement === 'corner' ? 36 : undefined}
        height={badgePlacement === 'corner' ? 36 : undefined}
      >
        <YStack
          width={32}
          height={32}
          flexShrink={0}
          alignSelf={badgePlacement === 'corner' ? 'flex-end' : undefined}
          borderRadius="$circle"
          backgroundColor="$operationsInfoSurfaceThemed"
          alignItems="center"
          justifyContent="center"
        >
          {icon}
        </YStack>
        {count !== undefined &&
          count > 0 &&
          (badgePlacement === 'corner' ? (
            <YStack
              alignSelf="flex-start"
              marginLeft={-24}
              width={28}
              flexShrink={0}
              minWidth={18}
              height={18}
              paddingHorizontal={4}
              borderRadius="$circle"
              borderWidth={2}
              borderColor="$background"
              backgroundColor="$feedCount"
              alignItems="center"
              justifyContent="center"
            >
              <Text color="$surfaceWhiteLiteral" fontSize={10} lineHeight={14} fontWeight="700">
                {count > 99 ? '99+' : count}
              </Text>
            </YStack>
          ) : (
            <YStack alignSelf="flex-start">
              <CountBadge count={count} />
            </YStack>
          ))}
      </XStack>
    </Button>
  );
}

export function FeedHeader({
  title,
  titleId,
  count,
  backLabel,
  onBack,
  actionLabel,
  actionDisabled,
  onAction,
}: {
  title: string;
  titleId?: string;
  count?: number;
  backLabel: string;
  onBack(): void;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?(): void;
}) {
  return (
    <XStack paddingHorizontal="$lg" paddingVertical="$sm" minHeight={52} gap="$sm" alignItems="center" flexWrap="wrap">
      <Button intent="ghost" iconOnly aria-label={backLabel} onPress={onBack}>
        <ArrowLeft size={20} color="$actionTextThemed" />
      </Button>
      <XStack flex={1} gap="$sm" alignItems="center">
        <Text
          id={titleId}
          tabIndex={-1}
          role="heading"
          aria-level={1}
          fontSize={22}
          lineHeight={28}
          fontWeight="700"
          color="$feedText"
        >
          {title}
        </Text>
        {count !== undefined && <CountBadge count={count} />}
      </XStack>
      {onAction && actionLabel && (
        <Button intent="ghost" disabled={actionDisabled} onPress={onAction}>
          {actionLabel}
        </Button>
      )}
    </XStack>
  );
}

export function FeedFilters<T extends string>({
  label,
  value,
  options,
  onChange,
  action,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
  action?: ReactNode;
}) {
  const { height } = useControlGeometry();
  return (
    <XStack
      aria-label={label}
      paddingHorizontal="$lg"
      gap={action ? '$sm' : '$lg'}
      flexWrap="wrap"
      alignItems="center"
      minHeight={isWeb ? undefined : Math.max(44, height ?? 36)}
      borderBottomWidth={1}
      borderColor="$operationsCardBorderThemed"
    >
      {options.map((option) => (
        <Button
          key={option.value}
          intent="ghost"
          minWidth={0}
          flexShrink={0}
          height={isWeb ? 44 : height}
          paddingHorizontal="$sm"
          borderRadius={0}
          borderBottomWidth={2}
          borderBottomColor={value === option.value ? '$primary' : 'transparent'}
          color={value === option.value ? '$primary' : '$feedSecondary'}
          fontSize={14}
          fontWeight="500"
          aria-pressed={value === option.value}
          onPress={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
      {action && (
        <XStack flexGrow={1} flexShrink={0} flexBasis="auto" justifyContent="flex-end">
          {action}
        </XStack>
      )}
    </XStack>
  );
}

export function FeedDateHeading({ children }: { children: ReactNode }) {
  return (
    <YStack paddingHorizontal="$lg" paddingTop="$md" paddingBottom="$sm">
      <Text role="heading" aria-level={2} fontSize={14} lineHeight={20} fontWeight="500" color="$feedSecondary">
        {children}
      </Text>
    </YStack>
  );
}

export function FeedItem({
  title,
  description,
  metadata,
  icon,
  unread,
  openLabel,
  disabled,
  onOpen,
  appearance = 'card',
}: {
  title: string;
  description: string;
  metadata: string;
  icon: ReactNode;
  unread: boolean;
  openLabel: string;
  disabled?: boolean;
  onOpen(): void;
  /** Edge-to-edge inbox rows with an internal mobile gutter; other surfaces retain their shape. */
  appearance?: 'card' | 'list';
}) {
  return (
    <InteractionRow
      borderRadius={appearance === 'list' ? 0 : 8}
      {...(!isWeb && appearance === 'list' ? { paddingHorizontal: '$lg' } : {})}
      backgroundColor={unread ? '$operationsSelectionSurfaceThemed' : '$background'}
      borderWidth={0}
      borderBottomWidth={1}
      borderColor="$operationsCardBorderThemed"
      gap="$sm"
      alignItems="flex-start"
      disabled={disabled}
      aria-label={openLabel}
      onPress={onOpen}
    >
      <YStack
        width={40}
        height={40}
        flexShrink={0}
        borderRadius="$field"
        backgroundColor={unread ? '$operationsProfileSurfaceThemed' : '$operationsInactiveSurfaceThemed'}
        alignItems="center"
        justifyContent="center"
      >
        {icon}
      </YStack>
      <YStack width={8} paddingTop={4} flexShrink={0}>
        <YStack width={8} height={8} borderRadius="$circle" backgroundColor={unread ? '$primary' : 'transparent'} />
      </YStack>
      <YStack flex={1} minWidth={0} gap={2}>
        <Text textAlign="left" color="$feedText" fontSize={14} lineHeight={20} fontWeight={unread ? '700' : '500'}>
          {title}
        </Text>
        <Text textAlign="left" color="$feedSecondary" fontSize={13} lineHeight={18}>
          {description}
        </Text>
        <Text textAlign="left" color="$feedMeta" fontSize={12} lineHeight={18}>
          {metadata}
        </Text>
      </YStack>
      <ChevronRight size={18} color="$feedMeta" />
    </InteractionRow>
  );
}
