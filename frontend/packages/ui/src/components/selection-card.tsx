import { Button as TamaguiButton, isWeb, styled, XStack, YStack } from 'tamagui';
import { Check } from '../icons';
import { Text } from './typography';
import { disabledTouch, insetFocus } from './interaction-feedback';

const SelectionFrame = styled(TamaguiButton, {
  name: 'UISelectionCard',
  unstyled: true,
  height: 'auto',
  minHeight: '$button',
  minWidth: 0,
  padding: '$md',
  borderRadius: '$button',
  borderWidth: 0,
  shadowColor: '$primary',
  shadowOpacity: 0.09,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 0 },
  ...(!isWeb ? { elevation: 2 } : {}),
  borderColor: '$borderColor',
  backgroundColor: '$background',
  alignItems: 'stretch',
  justifyContent: 'center',
  hoverStyle: { opacity: 0.9 },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: insetFocus,
  // The reason a choice is unavailable still needs to be readable.
  disabledStyle: { opacity: 1, ...disabledTouch },
  variants: {
    chosen: { true: { backgroundColor: '$subtle', shadowOpacity: 0.16 } },
  } as const,
});

export interface SelectionCardProps {
  label: string;
  description?: string;
  detail?: string;
  accessibilityLabel?: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/** Content-sized single-choice card; callers provide copy/state, while shared UI owns geometry and themed feedback. */
export function SelectionCard({
  label,
  description,
  detail,
  accessibilityLabel,
  selected,
  disabled,
  onSelect,
}: SelectionCardProps) {
  return (
    <SelectionFrame
      type="button"
      chosen={selected}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={accessibilityLabel}
      onPress={onSelect}
    >
      <XStack width="100%" alignItems="center" gap="$md">
        <YStack flex={1} minWidth={0} gap="$xs" alignItems="flex-start">
          <Text color="$color" fontWeight="700" style={{ overflowWrap: 'anywhere' }}>
            {label}
          </Text>
          {description && (
            <Text color="$muted" variant="caption">
              {description}
            </Text>
          )}
          {detail && (
            <Text color={disabled ? '$muted' : '$actionTextThemed'} fontWeight="600" variant="caption">
              {detail}
            </Text>
          )}
        </YStack>
        {selected && <Check size={20} color="$actionTextThemed" aria-hidden />}
      </XStack>
    </SelectionFrame>
  );
}
