import { applicationColors, brandColors, presentationColors } from './application-colors';
import { createUIConfig } from './config';
// Shared web palette: Console and reception use the same semantic values.
// Legacy operations role names remain aliases so existing widgets do not need screen-local restyling.
const webColors = presentationColors;

/** Shared Console and Extension presentation; base native/PWA tokens remain unchanged. */
export const createDesktopUIConfig = () =>
  createUIConfig({
    fontFamily: 'Inter, system-ui, sans-serif',
    color: {
      primary: brandColors.primary,
      foreground: webColors.foreground,
      muted: webColors.muted,
      pale: brandColors.pale,
      border: webColors.border,
      surface: '#FFFFFF',
      cardFooter: '#F8FAFC',
      operationsTextThemed: webColors.foreground,
      operationsTextMuted: webColors.muted,
      operationsTextMutedThemed: webColors.muted,
      operationsBorderThemed: webColors.border,
      operationsCardBorderThemed: webColors.border,
      operationsControlBorderThemed: webColors.border,
      operationsInputBorder: webColors.border,
      operationsInputBorderThemed: webColors.border,
      operationsNavigationBorderThemed: webColors.border,
      operationsSurfaceSubtle: applicationColors.desktopShellSurface,
      operationsSurfaceSubtleThemed: applicationColors.desktopShellSurface,
      operationsDisabledSurfaceThemed: applicationColors.desktopSurfaceMuted,
      operationsInactiveSurfaceThemed: applicationColors.desktopSurfaceMuted,
      operationsFieldSurfaceThemed: applicationColors.desktopSurfaceSubtle,
      operationsSearchSurfaceThemed: applicationColors.desktopSurfaceSubtle,
      operationsTabSurfaceThemed: applicationColors.desktopSurfaceMuted,
      operationsSuccessTextThemed: applicationColors.desktopSuccessText,
      operationsStatusSuccessThemed: applicationColors.desktopSuccessText,
      operationsOnlineTextThemed: applicationColors.desktopSuccessText,
      operationsSuccessSurfaceThemed: applicationColors.desktopSuccessSurface,
      operationsSuccessMutedThemed: applicationColors.desktopSuccessSurface,
      operationsWarningTextThemed: applicationColors.desktopWarningText,
      operationsWarningSurfaceThemed: applicationColors.desktopWarningSurface,
      operationsPendingSurfaceThemed: applicationColors.desktopWarningSurface,
      operationsDangerTextThemed: applicationColors.desktopDestructiveAction,
      operationsDangerSurfaceThemed: applicationColors.desktopDangerSurface,
      // Themed aliases are still resolved by createUIConfig's dark-role map.
      // Calendar and guest/staff colors retain their distinct operational meanings.
    },
    radius: { button: 8, field: 8, surface: 12 },
    size: { button: 40, field: 40 },
    typography: {
      body: { size: 13, lineHeight: 20 },
      label: { size: 12, lineHeight: 18 },
      button: { size: 13, lineHeight: 20, weight: '600' },
    },
  });
