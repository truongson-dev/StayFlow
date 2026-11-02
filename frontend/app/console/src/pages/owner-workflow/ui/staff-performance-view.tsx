import { StatusPill } from '@di/ui';
import { useState } from 'react';
import { useConsoleText } from '@/shared/i18n';
import type { StaffPerformance, StaffPerformanceWork } from '@repo/entities/process-map';
import { caseCode } from '../model/process-case-code';
import { durationText } from '../model/duration-text';
import type { WorkflowWorkspaceData } from '../model/process-workspace-model';
import { instantFormatter, locateWork, PROCESS_NAMES, workSeconds } from '../model/staff-performance-view';
import { StaffPersonDrawer } from './staff-person-drawer';
import styles from './staff-performance.module.css';
import { StaffTable } from './staff-table';

export interface StaffPerformanceState {
  data?: StaffPerformance;
  pending: boolean;
  failed: boolean;
  retry: () => void;
}

/** Staff load and pace from the work each person took, so a quiet moment still shows what the window held. */
export function StaffPerformanceView({
  workspace,
  state,
  days,
  windowLabel,
  timeZone,
}: {
  workspace: WorkflowWorkspaceData;
  state: StaffPerformanceState;
  days: number;
  windowLabel: string;
  timeZone?: string;
}) {
  const { t } = useConsoleText();
  const [staffId, setStaffId] = useState<string | null>(null);
  const performance = state.data;

  if (state.pending)
    return (
      <p role="status" className={styles.muted}>
        {t('Đang tải thông tin nhân viên…')}
      </p>
    );
  if (state.failed || !performance)
    return (
      <p role="alert" className={styles.muted}>
        {t('Chưa tải được thông tin nhân viên.')}{' '}
        <button type="button" className={styles.back} onClick={state.retry}>
          {t('Thử lại')}
        </button>
      </p>
    );
  return (
    <StaffTable
      people={performance.items}
      windowLabel={windowLabel}
      onSelect={setStaffId}
      drawer={
        staffId && (
          <StaffPersonPanel
            staffId={staffId}
            performance={performance}
            workspace={workspace}
            days={days}
            windowLabel={windowLabel}
            timeZone={timeZone}
            onClose={() => setStaffId(null)}
          />
        )
      }
    />
  );
}

/** The drawer of one person of the roster, wherever the reader came from. */
export function StaffPersonPanel({
  staffId,
  performance,
  workspace,
  days,
  windowLabel,
  timeZone,
  onClose,
}: {
  staffId: string;
  performance: StaffPerformance;
  workspace: WorkflowWorkspaceData;
  days: number;
  windowLabel: string;
  timeZone?: string;
  onClose: () => void;
}) {
  const person = performance.items.find((item) => item.id === staffId);
  if (!person) return null;
  const formatPoint = instantFormatter(timeZone, days > 1);
  const formatClock = instantFormatter(timeZone, false);
  const rows = workRows({ performance, workspace, formatPoint, formatClock });
  return (
    <StaffPersonDrawer
      key={person.id}
      person={person}
      windowLabel={windowLabel}
      formatPoint={formatPoint}
      formatClock={formatClock}
      renderOpen={(item) => <WorkRow key={`${item.taskId}:${item.elementId}`} rows={rows} item={item} />}
      renderDone={(item) => <DoneRow key={`${item.taskId}:${item.elementId}`} rows={rows} item={item} />}
      onClose={onClose}
    />
  );
}

interface WorkRows {
  spent: (item: StaffPerformanceWork) => number;
  expectedOf: (item: StaffPerformanceWork) => number | null;
  labelOf: (item: StaffPerformanceWork) => string;
  late: (item: StaffPerformanceWork) => boolean;
  formatPoint: (instant: string) => string;
  formatClock: (instant: string) => string;
}

/** How long each piece of work took, what it was and whether an open one has outlasted its step's expected time. */
function workRows({
  performance,
  workspace,
  formatPoint,
  formatClock,
}: {
  performance: StaffPerformance;
  workspace: WorkflowWorkspaceData;
  formatPoint: (instant: string) => string;
  formatClock: (instant: string) => string;
}): WorkRows {
  const now = Date.parse(performance.until);
  const spent = (item: StaffPerformanceWork) => workSeconds(item, now);
  const expectedOf = (item: StaffPerformanceWork) => {
    const { step } = locateWork(workspace.processes, item);
    const report = step ? workspace.reports[step.id] : undefined;
    return report?.thresholdSeconds ?? null;
  };
  const labelOf = (item: StaffPerformanceWork) => {
    const { step, stage, process } = locateWork(workspace.processes, item);
    return step?.label ?? stage?.label ?? process?.name ?? PROCESS_NAMES[item.processId] ?? 'Việc';
  };
  const late = (item: StaffPerformanceWork) => {
    const expected = expectedOf(item);
    return !item.endedAt && expected != null && spent(item) > expected;
  };
  return { spent, expectedOf, labelOf, late, formatPoint, formatClock };
}

function WorkRow({ rows, item }: { rows: WorkRows; item: StaffPerformanceWork }) {
  const { t } = useConsoleText();
  return (
    <li>
      <div className={styles.workItem}>
        <span>
          <strong>{t(rows.labelOf(item))}</strong>
          <small>
            {t('Lượt {0}, bắt đầu {1}', caseCode(item.caseId), rows.formatPoint(item.startedAt))}
            {item.endedAt ? `, ${t('xong {0}', rows.formatClock(item.endedAt))}` : ''}
          </small>
        </span>
        <span>{durationText(rows.spent(item), t)}</span>
        {rows.late(item) ? (
          <StatusPill compact tone="warning">
            {t('Đang trễ')}
          </StatusPill>
        ) : (
          <span />
        )}
      </div>
    </li>
  );
}

/** A finished task as a wide row: what it was, its case, when it began and ended and how long it took. */
function DoneRow({ rows, item }: { rows: WorkRows; item: StaffPerformanceWork }) {
  const { t } = useConsoleText();
  return (
    <div className={styles.doneRow}>
      <strong>{t(rows.labelOf(item))}</strong>
      <span>{caseCode(item.caseId)}</span>
      <span>{rows.formatPoint(item.startedAt)}</span>
      <span>{item.endedAt ? rows.formatPoint(item.endedAt) : '—'}</span>
      <span>{durationText(rows.spent(item), t)}</span>
    </div>
  );
}
