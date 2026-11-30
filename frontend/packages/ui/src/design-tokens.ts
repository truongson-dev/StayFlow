import { applicationColors, brandColors } from './application-colors';
// Extension / Page 1: extension-auth-fidelity tokens, read from Penpot.
export const designTokens = {
  color: {
    ...applicationColors,
    primary: brandColors.primary,
    success: '#00B881',
    disabledAction: '#D5E2F0',
    foreground: '#080D66',
    muted: '#6D85BF',
    pale: brandColors.pale,
    border: '#D4E2F3',
    surface: '#FFFFFF',
    cardFooter: '#F5F5F5',
  },
  // Checkbox uses the visible Background child, not the unpainted outer frame.
  radius: { field: 8, button: 10, surface: 14, circle: 32, checkbox: 4, otp: 7 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, fieldGap: 18 },
  size: { field: 36, button: 44, checkbox: 20, otpWidth: 38, otpHeight: 44, icon: 16, cardSection: 56 },
  typography: {
    caption: { size: 12, lineHeight: 18, weight: '400' },
    body: { size: 14, lineHeight: 20, weight: '400' },
    label: { size: 14, lineHeight: 20, weight: '500' },
    brand: { size: 14, lineHeight: 18, weight: '600' },
    subtitle: { size: 16, lineHeight: 22, weight: '400' },
    button: { size: 16, lineHeight: 22, weight: '600' },
    hero: { size: 24, lineHeight: 30, weight: '700' },
    // Large numerals (a countdown). Text keeps `$body`'s 20px line height unless a token or lineHeight says otherwise,
    // so a bare `fontSize={32}` draws taller than its line box and a scrolling parent clips its top.
    display: { size: 36, lineHeight: 42, weight: '600' },
    otp: { size: 20, lineHeight: 24, weight: '600' },
  },
} as const;

export type UITokenOverrides = {
  color?: Partial<Record<keyof typeof designTokens.color, string>>;
  radius?: Partial<Record<keyof typeof designTokens.radius, number>>;
  space?: Partial<Record<keyof typeof designTokens.space, number>>;
  size?: Partial<Record<keyof typeof designTokens.size, number>>;
  typography?: Partial<
    Record<
      keyof typeof designTokens.typography,
      {
        size?: number;
        lineHeight?: number;
        weight?: '400' | '500' | '600' | '700';
      }
    >
  >;
  /** Optional application theme roles; defaults remain unchanged. */
  darkTheme?: Partial<
    Record<
      | 'background'
      | 'backgroundHover'
      | 'backgroundPress'
      | 'color'
      | 'colorHover'
      | 'colorPress'
      | 'primary'
      | 'primaryForeground'
      | 'muted'
      | 'subtle'
      | 'borderColor'
      | 'borderColorHover'
      | 'borderColorFocus'
      | 'placeholderColor'
      | 'cardFooter',
      string
    >
  >;
  fontFamily?: string;
  /** Native family per weight, for system fonts that only embolden 700 from a weight alone; a mapped weight is dropped. */
  fontFace?: Partial<Record<'400' | '500' | '600' | '700', string>>;
};
