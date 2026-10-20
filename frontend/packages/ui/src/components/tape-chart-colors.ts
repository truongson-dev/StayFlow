import type { ColorTokens } from 'tamagui';

/**
 * What a bar or legend swatch looks like, by the part of a stay's life it stands for; the caller decides which of its
 * own states draws as which tone and what each is called. Soft fills are shared by bars and legend; darker text keeps
 * the hue readable without a heavy block.
 */
export const tapeChartColors = {
  tentative: { fill: '$operationsTapeHoldSurfaceThemed', text: '$operationsTapeHoldTextThemed' },
  upcoming: { fill: '$operationsTapeConfirmedSurfaceThemed', text: '$operationsTapeConfirmedTextThemed' },
  active: { fill: '$operationsTapeInHouseSurfaceThemed', text: '$operationsTapeInHouseTextThemed' },
  finished: { fill: '$operationsTapeDepartedSurfaceThemed', text: '$operationsTapeDepartedTextThemed' },
  blocked: { fill: '$operationsTapeBlockedSurfaceThemed', text: '$operationsTapeBlockedTextThemed' },
} as const satisfies Record<string, { fill: ColorTokens; text: ColorTokens }>;

/** `blocked` is a room block, never a stay or a clickable action. */
export type TapeChartTone = keyof typeof tapeChartColors;
