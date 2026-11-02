import { applicationColors, createUIConfig } from '@di/ui';

export const guestFontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

/** Guest reading on a phone: use its local UI font and the shared semantic palette. */
export const guestUIConfig = createUIConfig({
  fontFamily: guestFontFamily,
  color: {
    surface: '#FCFDFD',
    foreground: applicationColors.feedText,
    muted: applicationColors.desktopTextSecondary,
  },
  size: { field: 48, button: 48 },
  radius: { field: 14, button: 16, surface: 20 },
  typography: {
    body: { size: 16, lineHeight: 24 },
    label: { size: 14, lineHeight: 20 },
    caption: { size: 13, lineHeight: 20 },
    subtitle: { size: 16, lineHeight: 22 },
    hero: { size: 22, lineHeight: 28 },
  },
});
