import { applicationColors, brandColors, presentationColors } from './application-colors';
import { createUIConfig } from './config';
import { isWeb } from 'tamagui';
import { mobileControlMetrics } from './mobile-control-metrics';
import { designTokens } from './design-tokens';

const palette = designTokens.color;

// Native geometry is shared by screens and overlays; neutral colors follow Console.
export const createMobileUIConfig = () =>
  createUIConfig({
    fontFamily: isWeb ? 'Roboto, Arial, sans-serif' : 'sans-serif',
    // Android's system family renders 500/600 as regular unless the medium family is named; 700 keeps its weight.
    fontFace: { 500: 'sans-serif-medium', 600: 'sans-serif-medium' },
    color: {
      primary: brandColors.primary,
      foreground: presentationColors.foreground,
      muted: presentationColors.muted,
      mobileTextPrimary: presentationColors.foreground,
      mobileTextHeading: presentationColors.foreground,
      mobileTextStrong: presentationColors.foreground,
      mobileTextSecondary: presentationColors.muted,
      mobileTextLabel: presentationColors.muted,
      mobileTextTertiary: presentationColors.muted,
      mobileTextHint: presentationColors.muted,
      mobileBorderMuted: presentationColors.border,
      mobileDivider: presentationColors.border,
      operationsTextThemed: presentationColors.foreground,
      operationsTextMuted: presentationColors.muted,
      operationsTextMutedThemed: presentationColors.muted,
      operationsBorderThemed: presentationColors.border,
      operationsCardBorderThemed: presentationColors.border,
      operationsControlBorderThemed: presentationColors.border,
      operationsInputBorder: presentationColors.border,
      operationsInputBorderThemed: presentationColors.border,
      pale: palette.pale,
      border: presentationColors.border,
      surface: palette.surface,
      // Match the Extension canvas; cards, dialogs and inputs retain their own surface roles.
      operationsSurfaceSubtleThemed: applicationColors.desktopShellSurface,
      mobileInputSurface: palette.surface,
      mobileCardSurface: palette.surface,
      mobileSurfaceBright: palette.surface,
      mobileSurfacePale: palette.operationsSurfaceSubtleThemed,
      mobileSurfaceMuted: palette.operationsInactiveSurfaceThemed,
      mobileFooterSurface: palette.operationsFieldSurfaceThemed,
      mobileCardPale: palette.operationsSurfaceSubtleThemed,
      mobileSurfaceSubtle: palette.operationsSurfaceSubtleThemed,
      mobileSectionSurface: palette.operationsFieldSurfaceThemed,
      mobileCardMuted: palette.operationsFieldSurfaceThemed,
      mobileMessageInputSurface: palette.operationsFieldSurfaceThemed,
      mobileMessageBubbleSurface: palette.operationsFieldSurfaceThemed,
      mobileMessageOwnSurface: palette.pale,
      mobileMessageDateSurface: palette.operationsTabSurfaceThemed,
    },
    size: { field: mobileControlMetrics.field, button: mobileControlMetrics.button, otpHeight: 52, otpWidth: 32 },
    space: { fieldGap: 8 },
    // Soft, uniform shape language: 8 for controls, the shared 14 for cards.
    radius: { field: 8, button: 8, otp: 8 },
    // Modest weights: titles at 600 and button labels at 500.
    typography: {
      brand: { size: 18, lineHeight: 24, weight: '600' },
      button: { size: 14, lineHeight: 20, weight: '500' },
    },
  });
