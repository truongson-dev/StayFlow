import type { ProcessStandardInput } from '@repo/features/configure-process-standard';
import type { ProcessStandardRow } from './process-standard-rows';

/** One step's settings as typed in the drawer, before anything is saved. */
export interface StepDraft {
  mode: 'AUTO' | 'MANUAL';
  /** Seconds of the manual standard. */
  standard: string;
  /** Seconds of the late-alert mark; empty while none is set. */
  threshold: string;
}

export const MAX_STANDARD_SECONDS = 86_400;
export const MAX_THRESHOLD_SECONDS = 2_147_483_647;

export function settingsKey(processId: string, elementId: string) {
  return `${processId}:${elementId}`;
}

/** What the step holds now, as the drawer would show it for editing. */
export function baselineDraft(row: ProcessStandardRow): StepDraft {
  return {
    mode: row.manual ? 'MANUAL' : 'AUTO',
    standard: row.seconds == null ? '' : String(Math.round(row.seconds)),
    threshold: row.thresholdSeconds == null ? '' : String(row.thresholdSeconds),
  };
}

function whole(text: string, max: number): number | null {
  const value = Number(text);
  return text.trim() !== '' && Number.isSafeInteger(value) && value >= 1 && value <= max ? value : null;
}

/** A mark cannot be removed once set, so an emptied field is not a valid edit of a step that has one. */
export function draftIsValid(draft: StepDraft, row: ProcessStandardRow): boolean {
  if (draft.mode === 'MANUAL' && whole(draft.standard, MAX_STANDARD_SECONDS) == null) return false;
  if (draft.threshold.trim() === '') return row.thresholdSeconds == null;
  return whole(draft.threshold, MAX_THRESHOLD_SECONDS) != null;
}

/** The standard change to send, or null when the step's standard is as it was. */
export function standardChange(
  draft: StepDraft,
  row: ProcessStandardRow,
): Pick<ProcessStandardInput, 'mode' | 'manualSeconds'> | null {
  if (!row.hasStandard) return null;
  if (draft.mode === 'AUTO') return row.manual ? { mode: 'AUTO' } : null;
  const seconds = whole(draft.standard, MAX_STANDARD_SECONDS);
  if (seconds == null) return null;
  return row.manual && Math.round(row.seconds ?? NaN) === seconds ? null : { mode: 'MANUAL', manualSeconds: seconds };
}

/** The late-alert mark to save, or null when it is as it was. */
export function thresholdChange(draft: StepDraft, row: ProcessStandardRow): number | null {
  const seconds = whole(draft.threshold, MAX_THRESHOLD_SECONDS);
  return seconds != null && seconds !== row.thresholdSeconds ? seconds : null;
}

export function draftHasChange(draft: StepDraft, row: ProcessStandardRow): boolean {
  return standardChange(draft, row) != null || thresholdChange(draft, row) != null;
}

/** The mark that would let the step run its measured mean plus the allowed extra, once enough cases were measured. */
export function suggestedThreshold(row: ProcessStandardRow, minimumSamples: string, tolerance: string): number | null {
  const minimum = Number(minimumSamples);
  const percent = Number(tolerance);
  if (minimumSamples.trim() === '' || !Number.isSafeInteger(minimum) || minimum < 1) return null;
  if (tolerance.trim() === '' || !Number.isFinite(percent) || percent < 0 || percent > 1000) return null;
  if (row.sampleCount < minimum || row.meanSeconds == null || row.meanSeconds <= 0) return null;
  return Math.max(1, Math.ceil(row.meanSeconds * (1 + percent / 100)));
}
