import type { WorkflowVisit } from './process-workspace-model';

/** Rows shown at most; the rest are counted, and every late case stays in the table of its stage. */
export const MAX_LATE_CASES = 5;

export interface LateCase {
  /** Visit to open; the case's most overdue step when it is late in several. */
  visit: WorkflowVisit;
  processId: string;
  processLabel: string;
  stepLabel: string;
  ownerName: string;
  /** Seconds the step has run; null when the clock is unknown. */
  elapsedSeconds: number | null;
  /** Seconds after which the step counts as late; null when none is set. */
  limitSeconds: number | null;
}

/** How far past its limit a case is; a case with no known clock sorts last. */
const overdue = (item: LateCase) =>
  item.elapsedSeconds == null ? Number.NEGATIVE_INFINITY : item.elapsedSeconds - (item.limitSeconds ?? 0);

/** Cases running late right now, one per case, the most overdue first. */
export function lateCases(
  processes: {
    id: string;
    label: string;
    visits: WorkflowVisit[];
    isSlow: (visit: WorkflowVisit) => boolean;
    stepLabel: (visit: WorkflowVisit) => string;
    ownerName: (visit: WorkflowVisit) => string;
  }[],
): LateCase[] {
  const worst = new Map<string, LateCase>();
  for (const process of processes)
    for (const visit of process.visits) {
      if (!process.isSlow(visit)) continue;
      const item: LateCase = {
        visit,
        processId: process.id,
        processLabel: process.label,
        stepLabel: process.stepLabel(visit),
        ownerName: process.ownerName(visit),
        elapsedSeconds: visit.elapsedSeconds,
        limitSeconds: visit.thresholdSeconds ?? null,
      };
      const key = `${process.id}:${visit.caseId}`;
      const current = worst.get(key);
      if (!current || overdue(item) > overdue(current)) worst.set(key, item);
    }
  return [...worst.values()].sort((a, b) => overdue(b) - overdue(a));
}
