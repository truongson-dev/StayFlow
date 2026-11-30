import type { ComponentType, KeyboardEvent, ReactNode } from 'react';
import { styled, View, XStack, YStack } from 'tamagui';
import { ChoiceTileGroup } from './choice-tile';
import { insetFocus } from './interaction-feedback';
import { radioFocusIndex } from './tab-keyboard';
import { Text } from './typography';
import { useReducedMotion } from './use-reduced-motion';
import { Check, type IconProps } from '../icons';

export interface RadioCardOption {
  value: string;
  title: string;
  description?: string;
  /** A line under the description that gives an example; it is part of the card's accessible description. */
  detail?: string;
  /** A line icon above the title, which moves the chosen mark up beside it. */
  icon?: ComponentType<IconProps>;
  /** A picture above the title, centered under the chosen mark; for a card that is chosen by what it shows. */
  illustration?: ReactNode;
}

// Tamagui's Button always renders tabIndex 0; the roving tab stop needs a button frame that keeps the given one.
const RadioCard = styled(View, {
  name: 'UIRadioCard',
  role: 'radio',
  render: <button type="button" />,
  flex: 1,
  minWidth: 0,
  padding: '$md',
  flexDirection: 'row',
  alignItems: 'stretch',
  justifyContent: 'flex-start',
  borderRadius: '$button',
  borderWidth: 1,
  borderColor: '$borderColor',
  backgroundColor: '$background',
  cursor: 'pointer',
  hoverStyle: { opacity: 0.9 },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: insetFocus,
  disabledStyle: { opacity: 0.5, pointerEvents: 'none' },
  variants: {
    selected: { true: { borderColor: '$primary', backgroundColor: '$subtle' } },
  } as const,
});

/**
 * One pick out of large cards, in equal columns. It keeps the keyboard contract of a radio group: Tab reaches the
 * chosen card (or the first), and the arrow keys, Home and End move and choose.
 */
export function RadioCardGroup({
  label,
  value,
  options,
  disabled = false,
  large = false,
  minCardWidth,
  onValueChange,
}: {
  label: string;
  value: string;
  options: readonly RadioCardOption[];
  disabled?: boolean;
  /** A short title read at a glance, such as a room number. */
  large?: boolean;
  /**
   * Cards keep at least this width (px) and wrap into a single column when the container is too narrow for two,
   * instead of the fixed two columns.
   */
  minCardWidth?: number;
  onValueChange: (value: string) => void;
}) {
  const reduced = useReducedMotion();
  const stop = options.some((option) => option.value === value) ? value : options[0]?.value;
  const arrow = (event: KeyboardEvent<HTMLElement>) => {
    const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const from = radios.findIndex((radio) => radio.contains(event.target as Node));
    const next = radioFocusIndex(event.key, from, radios.length);
    if (next === null || disabled) return;
    event.preventDefault();
    radios[next]?.focus();
    const option = options[next];
    if (option) onValueChange(option.value);
  };
  const cards = options.map((option) => {
    const selected = option.value === value;
    const Icon = option.icon;
    const mark = (
      <YStack width={22} height={22} flexShrink={0}>
        {selected && (
          <YStack
            width={22}
            height={22}
            borderRadius={11}
            alignItems="center"
            justifyContent="center"
            backgroundColor="$primary"
            transition={reduced ? null : 'quick'}
            animateOnly={['opacity', 'transform']}
            enterStyle={reduced ? undefined : { opacity: 0, scale: 0.6 }}
          >
            <Check size={14} color="$primaryForeground" aria-hidden />
          </YStack>
        )}
      </YStack>
    );
    const copy = (
      <YStack flexGrow={1} flexShrink={1} minWidth={0} gap={4}>
        <Text
          fontSize={large ? 22 : 15}
          lineHeight={large ? 28 : 20}
          fontWeight="700"
          textAlign="left"
          style={{ overflowWrap: 'anywhere' }}
        >
          {option.title}
        </Text>
        {option.description && (
          <Text muted fontSize={13} lineHeight={18} textAlign="left" style={{ overflowWrap: 'anywhere' }}>
            {option.description}
          </Text>
        )}
        {option.detail && (
          <Text
            muted
            fontSize={13}
            lineHeight={18}
            fontStyle="italic"
            textAlign="left"
            style={{ overflowWrap: 'anywhere' }}
          >
            {option.detail}
          </Text>
        )}
      </YStack>
    );
    return (
      <RadioCard
        key={option.value}
        selected={selected}
        aria-checked={selected}
        aria-label={option.title}
        aria-description={[option.description, option.detail].filter(Boolean).join(' ') || undefined}
        tabIndex={option.value === stop ? 0 : -1}
        disabled={disabled}
        transition={reduced ? null : 'quick'}
        animateOnly={['backgroundColor', 'borderColor']}
        {...(minCardWidth ? { flexBasis: minCardWidth } : {})}
        onPress={() => onValueChange(option.value)}
      >
        {option.illustration ? (
          <YStack flexGrow={1} flexShrink={1} minWidth={0} gap={12}>
            <XStack justifyContent="flex-end" height={22}>
              {mark}
            </XStack>
            <YStack alignItems="center" marginTop={-22}>
              {option.illustration}
            </YStack>
            {copy}
          </YStack>
        ) : Icon ? (
          <YStack flexGrow={1} flexShrink={1} minWidth={0} gap={12}>
            <XStack alignItems="flex-start" justifyContent="space-between" gap={8}>
              <Icon size={32} color={selected ? '$primary' : '$muted'} />
              {mark}
            </XStack>
            {copy}
          </YStack>
        ) : (
          <XStack flex={1} minWidth={0} gap={8} alignItems="flex-start">
            {copy}
            {mark}
          </XStack>
        )}
      </RadioCard>
    );
  });
  return minCardWidth ? (
    <XStack role="radiogroup" aria-label={label} onKeyDown={arrow} flexWrap="wrap" gap="$md">
      {cards}
    </XStack>
  ) : (
    <ChoiceTileGroup label={label} role="radiogroup" onKeyDown={arrow}>
      {cards}
    </ChoiceTileGroup>
  );
}
