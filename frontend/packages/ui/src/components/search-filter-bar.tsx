import { useState, type ReactNode } from 'react';
import { isWeb, Tooltip, XStack, YStack } from 'tamagui';
import { Search, SlidersHorizontal, X } from '../icons';
import { Button } from './button';
import { Input, type InputProps } from './input';
import { useControlGeometry } from './control-density';
import { Text } from './typography';

/** One labelled, density-aware filter trigger for search toolbars; the caller owns the modal. */
export function FilterIconButton({
  label,
  count = 0,
  open,
  onPress,
  appearance = 'default',
}: {
  label: string;
  appearance?: 'default' | 'quiet';
  count?: number;
  open: boolean;
  onPress(): void;
}) {
  const button = (
    <Button
      iconOnly
      flexShrink={0}
      borderRadius="$circle"
      intent={count ? 'secondary' : appearance === 'quiet' ? 'ghost' : 'outline'}
      aria-label={label}
      aria-description={count ? `${count}` : undefined}
      aria-haspopup="dialog"
      aria-expanded={open}
      onPress={onPress}
    >
      <XStack width={32} height={32} flexShrink={0} alignItems="center" justifyContent="flex-start">
        <YStack width={32} height={32} flexShrink={0} alignItems="center" justifyContent="center">
          <SlidersHorizontal size={18} color="$actionTextThemed" />
        </YStack>
        {count > 0 && (
          <YStack
            alignSelf="flex-start"
            marginLeft={count < 10 ? -10 : count < 100 ? -14 : -20}
            marginTop={-4}
            flexShrink={0}
            minWidth={16}
            height={16}
            paddingHorizontal={3}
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
    </Button>
  );
  if (!isWeb) return button;
  return (
    <Tooltip focus={{ enabled: true, visibleOnly: true }} placement="bottom" delay={{ open: 250, close: 0 }}>
      <Tooltip.Trigger asChild aria-expanded={open}>
        {button}
      </Tooltip.Trigger>
      <Tooltip.Content paddingHorizontal={10} paddingVertical={6} borderRadius={8} backgroundColor="$color">
        <Text fontSize={12} color="$background">
          {count ? `${label} (${count})` : label}
        </Text>
      </Tooltip.Content>
    </Tooltip>
  );
}

/** Controlled search/filter toolbar; callers own filtering, timing and modal content. */
export function SearchFilterBar({
  value,
  onChange,
  searchLabel,
  clearLabel,
  filterActionLabel,
  filterCount = 0,
  filterOpen = false,
  onFilter,
  appearance = 'default',
  onSubmit,
  submitLabel,
  inputProps,
  trailingAction,
}: {
  value: string;
  onChange: (value: string) => void;
  searchLabel: string;
  clearLabel: string;
  filterActionLabel?: string;
  filterCount?: number;
  filterOpen?: boolean;
  onFilter?: () => void;
  appearance?: 'default' | 'quiet';
  onSubmit?: () => void;
  submitLabel?: string;
  inputProps?: Pick<InputProps, 'keyboardType' | 'autoCapitalize' | 'accessibilityLabel'>;
  /** Optional adjacent action, using the same toolbar row and hit-target height. */
  trailingAction?: ReactNode;
}) {
  const { height } = useControlGeometry();
  const [focused, setFocused] = useState(false);
  return (
    <XStack gap={8} alignItems="center" minHeight={appearance === 'quiet' ? Math.max(44, height ?? 36) : undefined}>
      <XStack
        flex={1}
        minWidth={0}
        height={appearance === 'quiet' ? (isWeb ? 36 : height) : (height ?? '$button')}
        borderWidth={isWeb && appearance === 'quiet' ? 0 : 1}
        borderColor={!isWeb && focused ? '$primary' : '$operationsInputBorderThemed'}
        borderRadius="$circle"
        backgroundColor={isWeb ? '$operationsSearchSurfaceThemed' : '$surfaceWhiteThemed'}
        paddingHorizontal={12}
        gap={6}
        alignItems="center"
      >
        {onSubmit ? (
          <Button
            intent="ghost"
            iconOnly
            width={28}
            minWidth={28}
            height={36}
            padding={0}
            hitSlop={4}
            aria-label={submitLabel ?? searchLabel}
            onPress={onSubmit}
          >
            <Search size={16} color="$operationsTextMutedThemed" />
          </Button>
        ) : (
          <Search size={16} color="$operationsTextMutedThemed" />
        )}
        <Input
          flex={1}
          minWidth={0}
          height={isWeb ? 34 : (height ?? 36) - 2}
          padding={0}
          borderWidth={0}
          backgroundColor="transparent"
          fontSize={13}
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={value}
          onChangeText={onChange}
          {...(!isWeb ? { onFocus: () => setFocused(true), onBlur: () => setFocused(false) } : {})}
          {...(onSubmit ? { returnKeyType: 'search', onSubmitEditing: onSubmit } : {})}
          {...inputProps}
          {...(!isWeb && appearance === 'quiet' ? { hitSlop: { top: 4, bottom: 4 } } : {})}
        />
        {Boolean(value) && (
          <Button
            intent="ghost"
            iconOnly
            width={24}
            minWidth={24}
            height={appearance === 'quiet' ? 36 : 28}
            {...(!isWeb && appearance === 'quiet' ? { hitSlop: 4 } : {})}
            padding={0}
            aria-label={clearLabel}
            onPress={() => onChange('')}
          >
            <X size={14} color="$operationsTextMutedThemed" />
          </Button>
        )}
      </XStack>
      {onFilter && (
        <FilterIconButton
          label={filterActionLabel ?? searchLabel}
          count={filterCount}
          open={filterOpen ?? false}
          onPress={onFilter}
          appearance={appearance}
        />
      )}
      {trailingAction && (
        <XStack flexShrink={0} alignItems="center">
          {trailingAction}
        </XStack>
      )}
    </XStack>
  );
}
