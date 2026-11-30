import { Label as TamaguiLabel, Text as TamaguiText, styled, type GetProps } from 'tamagui';

import { designTokens } from '../design-tokens';

const variants = Object.fromEntries(
  Object.keys(designTokens.typography).map((name) => [
    name,
    { fontSize: `$${name}`, lineHeight: `$${name}`, fontWeight: `$${name}` },
  ]),
) as { [K in keyof typeof designTokens.typography]: { fontSize: `$${K}`; lineHeight: `$${K}`; fontWeight: `$${K}` } };

export const Text = styled(TamaguiText, {
  name: 'UIText',
  fontFamily: '$body',
  fontSize: '$body',
  lineHeight: '$body',
  fontWeight: '$body',
  color: '$color',
  letterSpacing: 0,
  variants: { variant: variants, muted: { true: { color: '$muted' } } } as const,
});

export const Label = styled(TamaguiLabel, {
  name: 'UILabel',
  fontFamily: '$body',
  fontSize: '$label',
  lineHeight: '$label',
  fontWeight: '$label',
  color: '$color',
  letterSpacing: 0,
});

export type TextProps = GetProps<typeof Text>;
export type LabelProps = GetProps<typeof Label>;
