/**
 * A heat colour at the given opacity, for the soft halo around a hot step or flow. Theme values are hex, `rgb()` or
 * `hsl()`; anything else gives no halo rather than a solid patch.
 */
export function heatAlpha(color: string, alpha: number): string {
  const value = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const n = Number.parseInt(full, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const fn = /^(rgb|hsl)a?\(([^)]+)\)$/i.exec(value);
  if (fn?.[1] && fn[2]) {
    const parts = fn[2]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .slice(0, 3);
    if (parts.length === 3) return `${fn[1].toLowerCase()}a(${parts.join(', ')}, ${alpha})`;
  }
  return 'transparent';
}
