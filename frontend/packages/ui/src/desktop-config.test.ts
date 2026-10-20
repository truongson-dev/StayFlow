import { describe, expect, it } from 'vitest';
import { applicationColors } from './application-colors';
import { uiConfig } from './config';
import { createDesktopUIConfig } from './desktop-config';

const desktop = createDesktopUIConfig();

describe('shared web presentation', () => {
  it('resolves reception roles to the Console palette without changing base consumers', () => {
    const light = desktop.themes.light;
    expect(light.operationsTextThemed.val).toBe(light.color.val);
    expect(light.operationsTextMutedThemed.val).toBe(light.muted.val);
    for (const role of [
      'operationsBorderThemed',
      'operationsCardBorderThemed',
      'operationsInputBorderThemed',
    ] as const) {
      expect(light[role].val).toBe(light.borderColor.val);
    }
    expect(light.operationsSuccessTextThemed.val).toBe(applicationColors.desktopSuccessText);
    expect(light.operationsWarningTextThemed.val).toBe(applicationColors.desktopWarningText);
    expect(light.operationsDangerTextThemed.val).toBe(applicationColors.desktopDestructiveAction);
    expect(
      new Set([
        light.operationsSuccessTextThemed.val,
        light.operationsWarningTextThemed.val,
        light.operationsDangerTextThemed.val,
      ]).size,
    ).toBe(3);
    expect(uiConfig.themes.light.operationsTextThemed.val).toBe('#080D66');
    expect(uiConfig.themes.light.operationsTextMutedThemed.val).toBe('#6D85BF');
  });

  it('preserves readable dark roles and distinct calendar states in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const role of [
        'operationsTapeHoldSurfaceThemed',
        'operationsTapeConfirmedSurfaceThemed',
        'operationsTapeInHouseSurfaceThemed',
        'operationsTapeDepartedSurfaceThemed',
        'operationsTapeBlockedSurfaceThemed',
        'operationsGuestSurfaceThemed',
      ] as const) {
        expect(desktop.themes[theme][role].val).toBe(uiConfig.themes[theme][role].val);
      }
    }
    const dark = desktop.themes.dark;
    expect(dark.operationsTextThemed.val).toBe(dark.color.val);
    expect(dark.operationsTextMutedThemed.val).toBe(dark.gray11.val);
    expect(dark.operationsWarningTextThemed.val).toBe(dark.orange11.val);
    expect(dark.operationsDangerTextThemed.val).toBe(dark.red11.val);
    expect(dark.operationsSuccessTextThemed.val).toBe(dark.green11.val);
  });
});
