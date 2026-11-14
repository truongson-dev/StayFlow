import { useMobilePalette } from '../theme';
import type { ColorTokens } from '../primitives';
export function useChartPaint() {
  const palette = useMobilePalette();
  return (color: ColorTokens) => {
    const key = String(color).replace(/^\$/, '');
    const value = (palette as unknown as Record<string, { val: string }>)[key];
    return value ? String(value.val) : String(color);
  };
}
