import { styled, View, YStack } from 'tamagui';
import { outsetFocus } from './interaction-feedback';
import { RadioMark } from './radio-mark';
import type { RadioChoiceProps } from './radio-choice.types';
import { Text } from './typography';

// Tamagui's Button always renders tabIndex 0; a radio group needs a roving tab stop, so the frame is a plain button.
const RadioFrame = styled(View, {
  name: 'UIRadioChoice',
  role: 'radio',
  render: <button type="button" />,
  flexDirection: 'row',
  alignItems: 'flex-start',
  justifyContent: 'flex-start',
  gap: 8,
  minWidth: 0,
  minHeight: 24,
  flexShrink: 1,
  paddingVertical: 1,
  paddingHorizontal: 0,
  borderWidth: 0,
  borderRadius: 6,
  backgroundColor: 'transparent',
  hoverStyle: { backgroundColor: '$operationsTabSurfaceThemed' },
  pressStyle: { backgroundColor: '$subtle' },
  // The mark and text reach the edge, so the ring goes just outside the box instead of over them.
  focusVisibleStyle: outsetFocus,
  disabledStyle: { opacity: 0.5 },
});

/**
 * One round radio with its label. A label longer than the room wraps under itself instead of being clipped. Used on its
 * own it is a lone radio; `ChoicePicker` groups it with the arrow-key contract of a radio group.
 */
export function RadioChoice({ selected, label, onSelect, disabled = false, tabIndex }: RadioChoiceProps) {
  return (
    <RadioFrame aria-checked={selected} disabled={disabled} tabIndex={tabIndex} onPress={onSelect}>
      <YStack height={22} justifyContent="center" flexShrink={0}>
        <RadioMark selected={selected} />
      </YStack>
      <Text variant="button" textAlign="left" flexShrink={1} minWidth={0} style={{ overflowWrap: 'anywhere' }}>
        {label}
      </Text>
    </RadioFrame>
  );
}
