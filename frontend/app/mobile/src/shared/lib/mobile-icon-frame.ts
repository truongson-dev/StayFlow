import { useApplicationColor } from '../mobile-ui';

/** Resolve the existing theme ink; only the decorative background and border receive alpha. */
export function useMobileIconFrame(role: Parameters<typeof useApplicationColor>[0] = 'actionTextThemed') {
  const color = useApplicationColor(role);
  return {
    color,
    darkFrame: {
      backgroundColor: colorAlpha(color, 0.15),
      borderColor: colorAlpha(color, 0.25),
      borderWidth: 0.5,
    },
  };
}

export function colorAlpha(color: string, alpha: number): string {
  const value = color.trim();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value)?.[1];
  if (hex) {
    const expanded = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const rgb = Number.parseInt(expanded.slice(0, 6), 16);
    return `rgba(${(rgb >> 16) & 255}, ${(rgb >> 8) & 255}, ${rgb & 255}, ${alpha})`;
  }
  const fn = /^(rgb|hsl)a?\(([^)]+)\)$/i.exec(value);
  if (fn?.[1] && fn[2]) {
    const channels = fn[2]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .slice(0, 3);
    if (channels.length === 3) return `${fn[1].toLowerCase()}a(${channels.join(', ')}, ${alpha})`;
  }
  return 'transparent';
}
