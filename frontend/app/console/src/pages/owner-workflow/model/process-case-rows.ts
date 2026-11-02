import type { ProcessCaseItem, ProcessCaseStatus, ProcessCaseStatusFilter } from '@repo/entities/process-map';

/** The longest search text the server takes. */
export const CASE_SEARCH_MAX = 80;

/** What the status filter offers, in the order the dialog lists it; the server does the filtering. */
export const CASE_STATUS_FILTERS: ProcessCaseStatusFilter[] = ['ALL', 'RUNNING', 'COMPLETED', 'ABORTED', 'UNKNOWN'];

/** How a case is drawn in the status pill: a running case that a live clock reads as late shows as late. */
export type CaseChip = 'running' | 'late' | 'done' | 'aborted' | 'unknown';

export const CASE_CHIP_TONE = {
  running: 'info',
  late: 'danger',
  done: 'success',
  aborted: 'warning',
  unknown: 'neutral',
} as const;

export const CASE_CHIP_LABEL: Record<CaseChip, string> = {
  running: 'Đang chạy',
  late: 'Đang trễ',
  done: 'Đã xong',
  aborted: 'Đã hủy',
  unknown: 'Chưa rõ',
};

const CHIP: Record<ProcessCaseStatus, CaseChip> = {
  RUNNING: 'running',
  COMPLETED: 'done',
  ABORTED: 'aborted',
  UNKNOWN: 'unknown',
};

export const caseChip = (item: Pick<ProcessCaseItem, 'status'>, late: boolean): CaseChip =>
  item.status === 'RUNNING' && late ? 'late' : CHIP[item.status];

/**
 * The step a case stands at, or finished at: the step an open case is on, else the last one it passed (the server
 * sends the steps oldest first). `nameOf` names a step the server sent without a label; "—" when nothing says.
 */
export function caseStepLabel(item: ProcessCaseItem, nameOf: (elementId: string) => string | undefined): string {
  const step = item.currentStep ?? item.steps[item.steps.length - 1];
  if (!step) return '—';
  return step.label?.trim() || nameOf(step.elementId) || '—';
}
