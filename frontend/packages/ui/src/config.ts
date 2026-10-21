import { brandColors, operationsDarkColorRoles, mobileDarkColorRoles } from './application-colors';
import { themes as defaultThemes, tokens as defaultTokens } from '@tamagui/themes/v5';
import { createFont, createTamagui, createTokens, isWeb } from 'tamagui';

import { animations } from './animations';
import { designTokens, type UITokenOverrides } from './design-tokens';

const fontSizes = {
  1: 12,
  2: 13,
  3: 14,
  4: 15,
  true: 15,
  5: 16,
  6: 18,
  7: 22,
  8: 26,
  9: 30,
  10: 40,
  11: 46,
  12: 52,
  13: 60,
  14: 70,
  15: 85,
  16: 100,
};

export function createUIConfig(overrides: UITokenOverrides = {}) {
  const resolved = {
    color: { ...designTokens.color, ...overrides.color },
    size: { ...designTokens.size, ...overrides.size },
    radius: { ...designTokens.radius, ...overrides.radius },
    space: { ...designTokens.space, ...overrides.space },
  };
  const typography = Object.fromEntries(
    Object.entries(designTokens.typography).map(([name, value]) => [
      name,
      { ...value, ...overrides.typography?.[name as keyof typeof designTokens.typography] },
    ]),
  );
  type TypographyKey = keyof typeof designTokens.typography;
  const semanticSizes = Object.fromEntries(
    Object.entries(typography).map(([key, value]) => [key, value.size]),
  ) as Record<TypographyKey, number>;
  const semanticLineHeights = Object.fromEntries(
    Object.entries(typography).map(([key, value]) => [key, value.lineHeight]),
  ) as Record<TypographyKey, number>;
  const semanticWeights = Object.fromEntries(
    Object.entries(typography).map(([key, value]) => [key, value.weight]),
  ) as Record<TypographyKey, string>;
  const bodyFont = createFont({
    family:
      overrides.fontFamily ?? (isWeb ? '"Roboto Condensed", system-ui, sans-serif' : 'RobotoCondensed_400Regular'),
    ...(!isWeb && !overrides.fontFamily
      ? {
          face: {
            400: { normal: 'RobotoCondensed_400Regular' },
            500: { normal: 'RobotoCondensed_500Medium' },
            600: { normal: 'RobotoCondensed_600SemiBold' },
            700: { normal: 'RobotoCondensed_700Bold' },
          },
        }
      : !isWeb && overrides.fontFace
        ? {
            face: Object.fromEntries(
              Object.entries(overrides.fontFace).map(([weight, family]) => [weight, { normal: family }]),
            ),
          }
        : {}),
    size: { ...fontSizes, ...semanticSizes },
    lineHeight: {
      ...Object.fromEntries(Object.entries(fontSizes).map(([key, size]) => [key, Math.round(size * 1.5)])),
      ...semanticLineHeights,
    },
    weight: { 1: '400', ...semanticWeights },
    letterSpacing: { 1: 0 },
  });

  // One source for tokens, typography, themes, and responsive rules on both platforms.
  return createTamagui({
    tokens: createTokens({
      ...defaultTokens,
      color: resolved.color,
      radius: { ...defaultTokens.radius, ...resolved.radius },
      space: { ...defaultTokens.space, ...resolved.space },
      size: { ...defaultTokens.size, ...resolved.size },
    }),
    themes: {
      ...defaultThemes,
      light: {
        ...defaultThemes.light,
        ...resolved.color,
        background: resolved.color.surface,
        backgroundHover: resolved.color.pale,
        backgroundPress: resolved.color.pale,
        color: resolved.color.foreground,
        colorHover: resolved.color.foreground,
        colorPress: resolved.color.foreground,
        borderColor: resolved.color.border,
        borderColorHover: resolved.color.primary,
        borderColorFocus: resolved.color.primary,
        placeholderColor: resolved.color.muted,
        primary: resolved.color.primary,
        primaryForeground: resolved.color.surface,
        muted: resolved.color.muted,
        subtle: resolved.color.pale,
        cardFooter: resolved.color.cardFooter,
      },
      // Penpot only defines a light palette. Preserve the existing dark foundation.
      dark: {
        ...defaultThemes.dark,
        ...resolved.color,
        ...Object.fromEntries(
          Object.entries({ ...operationsDarkColorRoles, ...mobileDarkColorRoles }).map(([role, token]) => [
            role,
            token.startsWith('blue')
              ? token === 'blue11'
                ? brandColors.darkAccent
                : token === 'blue2' || token === 'blue3'
                  ? brandColors.darkSurface
                  : brandColors.darkSelected
              : defaultThemes.dark[token as keyof typeof defaultThemes.dark],
          ]),
        ),
        primary: resolved.color.primary,
        primaryForeground: resolved.color.surface,
        muted: defaultThemes.dark.placeholderColor,
        subtle: defaultThemes.dark.backgroundHover,
        cardFooter: defaultThemes.dark.backgroundHover,
        ...overrides.darkTheme,
      },
    },
    fonts: { body: bodyFont, heading: createFont({ ...bodyFont, weight: { 1: '600' } }) },
    media: {
      formNarrow: { maxWidth: 760 },
      compact: { maxWidth: 640 },
      touch: { pointer: 'coarse' },
      wide: { minWidth: 1024 },
    },
    animations,
    settings: {
      defaultFont: 'body',
      onlyAllowShorthands: false,
      styleCompat: 'react-native',
    },
  });
}

export const uiConfig = createUIConfig();

export const tokens = uiConfig.tokens;
export const themes = uiConfig.themes;
export const fonts = uiConfig.fonts;
export type UITheme = 'light' | 'dark';

export type UIConfig = typeof uiConfig;

declare module 'tamagui' {
  // Tamagui uses declaration merging to apply the shared configuration to component props.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TamaguiCustomConfig extends UIConfig {}
}
