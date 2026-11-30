import { describe, expect, it } from 'vitest';
import { createUIConfig } from './config';
import { tapeChartColors } from './components/tape-chart-colors';

const config = createUIConfig();

function colorChannels(color: string): number[] {
  if (/^#[\da-f]{6}$/i.test(color)) {
    return color
      .slice(1)
      .match(/.{2}/g)!
      .map((channel) => parseInt(channel, 16) / 255);
  }
  const rgb = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:,\s*1(?:\.0+)?)?\s*\)$/i);
  if (rgb) return rgb.slice(1).map((channel) => Number(channel) / 255);
  const hsl = color.match(/^hsla?\(\s*([\d.]+)[,\s]+([\d.]+)%[,\s]+([\d.]+)%(?:,\s*1(?:\.0+)?)?\s*\)$/i);
  if (hsl) {
    const hue = Number(hsl[1]);
    const saturation = Number(hsl[2]) / 100;
    const lightness = Number(hsl[3]) / 100;
    const amplitude = saturation * Math.min(lightness, 1 - lightness);
    return [0, 8, 4].map((offset) => {
      const phase = (offset + hue / 30) % 12;
      return lightness - amplitude * Math.max(-1, Math.min(phase - 3, 9 - phase, 1));
    });
  }
  throw new Error(`Unsupported theme color: ${color}`);
}

function luminance(color: string) {
  const rgb = colorChannels(color).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}

describe('semantic feedback text', () => {
  it.each(['light', 'dark'] as const)('retains normal-text contrast on the %s reading surface', (theme) => {
    for (const role of ['actionDangerTextThemed', 'actionWarningTextThemed'] as const) {
      const foreground = config.themes[theme][role].val;
      const background = config.themes[theme].background.val;
      const lighter = Math.max(luminance(foreground), luminance(background));
      const darker = Math.min(luminance(foreground), luminance(background));
      expect((lighter + 0.05) / (darker + 0.05), `${role}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('tape chart tone colors', () => {
  it.each(['light', 'dark'] as const)('keeps every tone readable on its legend fill in %s mode', (mode) => {
    const theme = config.themes[mode];
    for (const [tone, palette] of Object.entries(tapeChartColors)) {
      const foreground = String(theme[palette.text.slice(1) as keyof typeof theme].val);
      const background = String(theme[palette.fill.slice(1) as keyof typeof theme].val);
      const lighter = Math.max(luminance(foreground), luminance(background));
      const darker = Math.min(luminance(foreground), luminance(background));
      expect((lighter + 0.05) / (darker + 0.05), `${tone}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
