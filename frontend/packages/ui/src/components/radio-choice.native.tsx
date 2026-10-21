import { Button } from './button';
import { mobileControlMetrics } from '../mobile-control-metrics';
import { RadioMark } from './radio-mark';
import type { RadioChoiceProps } from './radio-choice.types';
import { Text } from './typography';

/**
 * One round radio with its label, at the 44 dp touch target. The native role and state are explicit, because a screen
 * reader reads `accessibilityState`, not the web `aria-checked`. A longer label wraps instead of being clipped.
 */
export function RadioChoice({ selected, label, onSelect, disabled = false }: RadioChoiceProps) {
  return (
    <Button
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      intent="ghost"
      height="auto"
      minHeight={44}
      minWidth={0}
      flexShrink={1}
      padding={0}
      gap={8}
      justifyContent="flex-start"
      onPress={onSelect}
    >
      <RadioMark selected={selected} />
      <Text
        color="$color"
        fontSize={mobileControlMetrics.font}
        lineHeight={mobileControlMetrics.lineHeight}
        fontWeight="600"
        textAlign="left"
        flexShrink={1}
        minWidth={0}
      >
        {label}
      </Text>
    </Button>
  );
}
