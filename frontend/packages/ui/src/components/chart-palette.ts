import { useCallback } from 'react';
import { getTokenValue, getVariableValue, useTheme, type ColorTokens, type Token } from 'tamagui';

/** SVG paint cannot consume Tamagui tokens, so `$role` colors are resolved from the active theme. */
export function useChartPaint(): (color: ColorTokens) => string {
  const theme = useTheme();
  return useCallback(
    (color) =>
      String(
        typeof color === 'string' && color.startsWith('$')
          ? getVariableValue(theme[color.slice(1) as keyof typeof theme]) || getTokenValue(color as Token, 'color')
          : color,
      ),
    [theme],
  );
}
