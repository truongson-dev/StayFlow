import type { ComponentRef, ReactNode, Ref } from 'react';
import { Button as TamaguiButton, isWeb, styled } from 'tamagui';
import { disabledTouch, insetFocus, outsetFocus } from './interaction-feedback';

const ContentActionFrame = styled(TamaguiButton, {
  name: 'UIContentActionCard',
  unstyled: true,
  flexDirection: 'row',
  height: 'auto',
  minHeight: 0,
  minWidth: 0,
  padding: 12,
  gap: '$sm',
  borderRadius: '$radius.surface',
  borderWidth: 0,
  shadowColor: '$primary',
  shadowOpacity: 0.09,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 0 },
  ...(!isWeb ? { elevation: 2 } : {}),
  borderColor: '$borderColor',
  backgroundColor: '$background',
  color: '$actionTextThemed',
  fontFamily: '$body',
  alignItems: 'flex-start',
  justifyContent: 'flex-start',
  hoverStyle: { opacity: 0.9 },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: insetFocus,
  disabledStyle: { opacity: 0.5, ...disabledTouch },
  variants: {
    fill: { true: { flex: 1 } },
    density: {
      default: {},
      compact: { paddingHorizontal: 8, paddingVertical: 6, minHeight: 48 },
    },
    tone: {
      default: {},
      subtle: { backgroundColor: '$subtle' },
    },
    appearance: {
      outline: {},
      plain: {
        padding: 0,
        borderWidth: 0,
        backgroundColor: 'transparent',
        // No surface to round, and a ring follows this radius: a larger one cuts into the corners of the text box.
        borderRadius: 4,
        minHeight: 48,
        shadowOpacity: 0,
        ...(!isWeb ? { elevation: 0 } : {}),
      },
    },
    /** `outside`: the ring is an outline off the edge, for content that reaches the edge and must not be painted over. */
    focusRing: { outside: { focusVisibleStyle: outsetFocus } },
  } as const,
});

export interface ContentActionCardProps {
  accessibilityLabel: string;
  onPress: () => void;
  children: ReactNode;
  disabled?: boolean;
  /**
   * Fill a caller's measured content slot; shared UI retains all card/control geometry. A filled plain card keeps its
   * ring inside the slot, which clips anything outside it; other plain cards ring just outside their edge.
   */
  fill?: boolean;
  /** Quiet opener within an existing surface; shared UI retains a 48px minimum hit target. */
  appearance?: 'outline' | 'plain';
  density?: 'default' | 'compact';
  tone?: 'default' | 'subtle';
  testID?: string;
  /** Lets a surrounding `FieldGroup` focus this opener when the problem it opens is the first one. */
  ref?: Ref<ComponentRef<typeof ContentActionFrame>>;
}

/** Opens content; unlike SelectionCard this action has no selected or pressed state. */
export function ContentActionCard({
  accessibilityLabel,
  onPress,
  children,
  disabled = false,
  fill = false,
  appearance = 'outline',
  density = 'default',
  tone = 'default',
  testID,
  ref,
}: ContentActionCardProps) {
  return (
    <ContentActionFrame
      ref={ref}
      type="button"
      aria-label={accessibilityLabel}
      disabled={disabled}
      fill={fill}
      density={appearance === 'plain' ? 'default' : density}
      tone={appearance === 'plain' ? 'default' : tone}
      appearance={appearance}
      focusRing={appearance === 'plain' && !fill ? 'outside' : undefined}
      data-testid={testID}
      onPress={onPress}
    >
      {children}
    </ContentActionFrame>
  );
}
