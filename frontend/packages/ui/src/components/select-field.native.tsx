import { useState } from 'react';
import { YStack } from 'tamagui';
import { useControlGeometry } from './control-density';
import { Button } from './button';
import { Check, ChevronDown } from '../icons';
import type { SelectFieldProps } from './select-field.types';
import { Text } from './typography';

/** Native choices expand in normal flow without a platform picker dependency. */
export function SelectField<Value extends string>({
  id,
  value,
  options,
  onValueChange,
  disabled,
  accessibilityLabel,
  appearance,
}: SelectFieldProps<Value>) {
  const { fieldHeight } = useControlGeometry();
  const [open, setOpen] = useState(false);
  const expanded = open && !disabled;
  const desktop = appearance === 'desktop';
  return (
    <YStack gap={4}>
      <Button
        id={id}
        height={fieldHeight}
        minHeight={fieldHeight}
        intent={desktop ? 'outline' : 'secondary'}
        {...(desktop ? { borderColor: '$desktopBorder', borderRadius: 10, justifyContent: 'flex-start' } : {})}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded, disabled }}
        onPress={() => setOpen((current) => !current)}
      >
        {desktop ? (
          <>
            <Text flex={1} fontSize={14} color="$color" numberOfLines={1}>
              {options.find((option) => option.value === value)?.label ?? ''}
            </Text>
            <ChevronDown size={16} color="$muted" />
          </>
        ) : (
          (options.find((option) => option.value === value)?.label ?? '')
        )}
      </Button>
      {expanded &&
        options.map((option, index) => (
          <YStack key={option.value} gap={4}>
            {option.group !== undefined && option.group !== options[index - 1]?.group && (
              <Text variant="caption" muted accessibilityRole="header">
                {option.group}
              </Text>
            )}
            <Button
              height="auto"
              minHeight={44}
              paddingVertical={8}
              intent={desktop ? (option.value === value ? 'secondary' : 'ghost') : 'secondary'}
              {...(desktop ? { justifyContent: 'flex-start' } : {})}
              accessibilityState={{ selected: option.value === value }}
              onPress={() => {
                setOpen(false);
                onValueChange(option.value);
              }}
            >
              {desktop ? (
                <>
                  <Text flex={1} fontSize={14}>
                    {option.label}
                  </Text>
                  {option.value === value && <Check size={16} color="$primary" />}
                </>
              ) : (
                option.label
              )}
            </Button>
          </YStack>
        ))}
    </YStack>
  );
}
