import type { Translate } from '@/shared/i18n';
import { staffRoleLabel } from '@repo/entities/access';
import type { StaffPerformanceItem, StaffPerformanceWork } from '@repo/entities/process-map';
import { stepsOf } from './process-step-performance';
import type { WorkflowProcess, WorkflowStage, WorkflowStep } from './process-workspace-model';

const roleLabel = (code: string, t: Translate) => {
  const label = staffRoleLabel(code);
  return label ? t(label.key, ...(label.values ?? [])) : code;
};

export const roleOf = (person: StaffPerformanceItem, t: Translate) =>
  person.roleCodes.map((code) => roleLabel(code, t)).join(', ') || t('Chưa có vai trò');

/** The roles that actually occur among the people, for the role filter; sorted by their label. */
export function roleOptions(people: StaffPerformanceItem[], t: Translate) {
  const codes = [...new Set(people.flatMap((person) => person.roleCodes))];
  return codes
    .map((code) => ({ value: code, label: roleLabel(code, t) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0])
    .join('');

export interface StaffSummary {
  onDuty: number;
  total: number;
  completed: number;
  open: number;
  /** People holding at least one open task. */
  holding: number;
  /** Mean of the window averages of those who have one; people without data are not counted as 0. */
  averagePercent: number | null;
}

/** The roster's four headline figures. */
export function staffSummary(people: StaffPerformanceItem[]): StaffSummary {
  const averages = people.flatMap((person) => (person.averageLoadPercent == null ? [] : [person.averageLoadPercent]));
  return {
    onDuty: people.filter((person) => person.onDuty).length,
    total: people.length,
    completed: people.reduce((sum, person) => sum + person.completedCount, 0),
    open: people.reduce((sum, person) => sum + person.openCount, 0),
    holding: people.filter((person) => person.openCount > 0).length,
    averagePercent: averages.length
      ? Math.round(averages.reduce((sum, value) => sum + value, 0) / averages.length)
      : null,
  };
}

/** Someone off shift with nothing open has no live reading to show. */
export const hasLiveReading = (person: StaffPerformanceItem) => person.onDuty || person.openCount > 0;

/** Busiest bucket of the window, the first one when several tie; null without a series. */
export function peakPoint(person: StaffPerformanceItem) {
  const top = Math.max(0, ...person.series.map((point) => point.loadPercent));
  return top > 0 ? person.series.find((point) => point.loadPercent === top) : undefined;
}

/** Names of the processes the owner page does not draw, so their work still reads as something. */
export const PROCESS_NAMES: Record<string, string> = { Process_StaffTask: 'Việc nội bộ' };

/** Where a piece of work sits in the process it came from; parts the map no longer knows stay absent. */
export function locateWork(
  processes: WorkflowProcess[],
  work: StaffPerformanceWork,
): { process?: WorkflowProcess; stage?: WorkflowStage; step?: WorkflowStep } {
  const process = processes.find((item) => item.id === work.processId);
  const stage = process?.stages.find((item) => item.elementIds.includes(work.elementId));
  const step = stage ? stepsOf(stage).find((item) => item.elementIds.includes(work.elementId)) : undefined;
  return { process, stage, step };
}

/** Hotel-local clock text for an instant; the day and month come first when the window spans several days. */
export function instantFormatter(timeZone: string | undefined, withDate: boolean) {
  const format = new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  });
  return (instant: string) => {
    const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
    const clock = `${parts.hour}:${parts.minute}`;
    return withDate ? `${parts.day}/${parts.month} ${clock}` : clock;
  };
}

/** Seconds a piece of work has been held, up to its end or to `nowMs` while it is still open. */
export const workSeconds = (work: StaffPerformanceWork, nowMs: number) =>
  Math.max(0, ((work.endedAt ? Date.parse(work.endedAt) : nowMs) - Date.parse(work.startedAt)) / 1000);
