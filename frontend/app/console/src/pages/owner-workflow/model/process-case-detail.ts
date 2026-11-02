import type { ProcessCaseItem } from '@repo/entities/process-map';
import { deviationLevel, deviationPercent, deviationTone, type DeviationTone } from './process-step-standard';

export type CaseStepStandard = { referenceSeconds: number | null; warningBands: number[] };

export type CaseStepRow = {
  id: string;
  label: string;
  person: string | null;
  startedAt: string;
  completedAt: string | null;
  /** Null while the step is open or if it never finished. */
  seconds: number | null;
  /** Percent above its standard; absent without a standard or a finished run. */
  deviation?: number;
  tone?: DeviationTone;
};

/** Each visit of a case against its own step's standard; there is no standard for a whole case. */
export function caseStepRows(
  item: Pick<ProcessCaseItem, 'steps'>,
  stepName: (elementId: string) => string | undefined,
  standardOf: (elementId: string) => CaseStepStandard | undefined,
): CaseStepRow[] {
  return item.steps.map((step) => {
    const seconds = step.completedAt
      ? Math.max(0, Math.round((Date.parse(step.completedAt) - Date.parse(step.startedAt)) / 1000))
      : null;
    const standard = standardOf(step.elementId);
    const deviation = seconds == null ? undefined : deviationPercent(seconds, standard?.referenceSeconds);
    return {
      id: `${step.elementId}:${step.startedAt}`,
      label: step.label?.trim() || stepName(step.elementId) || '—',
      person: step.assigneeName ?? null,
      startedAt: step.startedAt,
      completedAt: step.completedAt ?? null,
      seconds,
      deviation,
      tone:
        deviation == null || !standard
          ? undefined
          : deviationTone(deviationLevel(deviation, standard.warningBands), standard.warningBands.length),
    };
  });
}

export const overStandard = (rows: CaseStepRow[]) => rows.filter((row) => row.tone && row.tone !== 'good');

/** Steps past their standard; null when no step of the case could be judged. */
export const stepsOverStandard = (rows: CaseStepRow[]) =>
  rows.some((row) => row.tone) ? overStandard(rows).length : null;
