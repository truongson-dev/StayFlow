import type { ProcessSummary, TransitionStatus } from '@repo/entities/process-map';

/** Surface and text role of a status pill. */
export const statusColors = {
  RED: ['$operationsDangerSurfaceThemed', '$operationsDangerTextThemed'],
  ORANGE: ['$mobileWarningSurface', '$mobileWarningText'],
  YELLOW: ['$mobileWarningSurface', '$mobileWarningText'],
  GREEN: ['$mobileSuccessSurface', '$mobileSuccessText'],
  INSUFFICIENT_DATA: ['$mobileSurfaceMuted', '$mobileTextSecondary'],
} as const satisfies Record<TransitionStatus, readonly [string, string]>;
/** A process the analysis server did not answer for is drawn like one without enough data. */
export function summaryColors(status: ProcessSummary['status']) {
  return statusColors[status ?? 'INSUFFICIENT_DATA'];
}
