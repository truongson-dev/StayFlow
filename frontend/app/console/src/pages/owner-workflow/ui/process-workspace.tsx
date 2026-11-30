'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  NavigationTabs,
  Bed,
  Check,
  Clipboard,
  KeyRound,
  ListChecks,
  Send,
  ShieldCheck,
  User,
  Users,
  Workflow,
  type IconProps,
} from '@di/ui';
import { ActivityRail, DesktopOverlay } from '@di/ui/desktop.web';
import type {
  WorkflowWorkspaceData,
  WorkflowIcon,
  WorkflowProcess,
  WorkflowStage,
  WorkflowStep,
  WorkflowVisit,
} from '../model/process-workspace-model';
import styles from './process-workspace.module.css';
import live from './process-live.module.css';
import { ProcessPeriodReport } from './process-period-report';
import { ProcessAttention } from './process-attention';
import { lateCases, type LateCase } from '../model/process-attention';
import { periodFigure } from '../model/process-period-stats';
import { MIN_BASELINE_SAMPLES, periodSteps, stepsOf, type PeriodStep } from '../model/process-step-performance';
import { mapTone, rankedSteps, statusTone, toneWord, worstTone } from '../model/process-stage-health';
import { stageWait } from '../model/process-stage-wait';
import {
  compactCount,
  liveTonesByStep,
  stageFinished,
  stageTiming,
  slowStepCount,
  stepToneCounts,
} from '../model/process-day-summary';
import { ProcessStepDrawer } from './process-step-drawer';
import { StaffPerformanceView, StaffPersonPanel, type StaffPerformanceState } from './staff-performance-view';
import { ProcessOperationsOverview } from './process-operations-overview';
import { ProcessStageSteps } from './process-stage-steps';
import { ProcessStepPerformance } from './process-step-performance';
import { ProcessBranchGraph } from './process-branch-graph';
import { ProcessFullMap } from './process-full-map';
import {
  ProcessLiveHeader,
  ProcessPicker,
  ProcessStepDetail,
  ProcessStagePanel,
  type StageMetricMode,
} from './process-live-panels';
import { useWorkflowTokenMotion } from '../model/use-workflow-token-motion';
import { caseCode } from '../model/process-case-code';
import type { CaseStepStandard } from '../model/process-case-detail';
import { durationText } from '../model/duration-text';
import { signedPercent } from '../model/percent-text';
import { useConsoleText } from '@/shared/i18n';
import { type ProcessActivityConnectionStatus, type ProcessPeriod } from '@repo/entities/process-map';
import { shortStepName } from '../model/process-phase';
import { useHotelToday } from '@/shared/lib';
import { periodLabel } from '../model/process-period-label';
import type { ProcessSettingsTarget } from './process-standard-settings';

/** What the host needs to read the cases of the viewed process, and the live facts the list joins by case id. */
type CasesRenderer = (context: {
  processId: string;
  period: ProcessPeriod;
  /** Cases a live clock reads as late right now. */
  lateCaseIds: ReadonlySet<string>;
  /** Name of a step of the process by its BPMN element id. */
  stepName: (elementId: string) => string | undefined;
  /** Processing standard of a step by its BPMN element id. */
  standardOf: (elementId: string) => CaseStepStandard | undefined;
}) => ReactNode;
/** What the host needs to open one case from a live token. */
type CaseRenderer = (context: {
  caseId: string;
  processId: string;
  processName: string;
  stepName: (elementId: string) => string | undefined;
  standardOf: (elementId: string) => CaseStepStandard | undefined;
  /** Its live token; absent once the case left the board. */
  visit?: {
    late: boolean;
    paused: boolean;
    elapsedSeconds: number | null;
    enteredAt?: string;
    person: string;
  };
  onOpenStaff?: () => void;
  onClose: () => void;
}) => ReactNode;
/** What the host needs to read when the viewed process is busiest. */
type PeakHoursRenderer = (context: { processId: string; period: ProcessPeriod; windowLabel: string }) => ReactNode;
const processChoices = [
  { id: 'Process_CheckIn', label: 'Nhận phòng' },
  { id: 'Process_GuestServiceRequest', label: 'Yêu cầu phòng' },
  { id: 'Process_Checkout', label: 'Trả phòng' },
];

/** The rail reads the page's shared token board; the step drawer reads the same one, so both always agree. */
function WorkflowActivityRail({
  process,
  motion,
  ...props
}: ComponentProps<typeof ActivityRail> & {
  process: WorkflowProcess;
  motion: ReturnType<typeof useWorkflowTokenMotion>;
}) {
  const { t } = useConsoleText();
  return (
    <ActivityRail
      {...props}
      items={props.items.map((item) => ({
        ...item,
        tokens: process.liveMap
          ? (motion.standingByStage[item.id] ?? []).map((token) => ({
              ...token,
              label: t('Xem lượt {0} tại {1}', caseCode(token.caseId), item.label),
            }))
          : item.tokens,
      }))}
      moves={motion.moves}
      onMoveEnd={motion.finishMove}
      onTokenSelect={(id) => {
        const visit = process.visits.find((item) => item.id === `${process.id}:${id}`);
        props.onTokenSelect?.(visit?.id ?? id);
      }}
    />
  );
}

type DrawerState =
  { kind: 'stage' } | { kind: 'steps' } | { kind: 'case'; caseId: string } | { kind: 'staff'; staffId: string };
const icons: Record<WorkflowIcon, ComponentType<IconProps>> = {
  document: Clipboard,
  person: User,
  bed: Bed,
  payment: Clipboard,
  key: KeyRound,
  check: Check,
  service: Send,
  verify: ShieldCheck,
};
const referenceOf = (process: WorkflowProcess, visit: WorkflowVisit): WorkflowStep => {
  const stage = process.stages.find((current) => current.id === visit.stageId) ?? process.stages[0]!;
  return stepsOf(stage).find((current) => current.id === visit.stepId) ?? stage;
};

const hasActivity = (item: WorkflowProcess) =>
  item.visits.length > 0 || (item.dailyRows?.length ?? 0) > 0 || Boolean(item.periodReport);

/** The process the URL names, else the first one that has anything to show, so the page never opens on an empty one. */
function startingProcess(data: WorkflowWorkspaceData, requested?: string) {
  const named = data.processes.find((item) => item.id === requested);
  if (named) return named.id;
  const ordered = processChoices.flatMap((choice) => data.processes.filter((item) => item.id === choice.id));
  return (ordered.find(hasActivity) ?? data.processes[0]!).id;
}

export type WorkspaceView = 'live' | 'staff' | 'report';

interface ProcessWorkspaceProps {
  data: WorkflowWorkspaceData;
  initialProcessId?: string;
  /** Extra actions next to the period control. */
  toolbar?: ReactNode;
  /** The span every figure follows; the workspace keeps its own choice (today) when omitted. */
  period?: ProcessPeriod;
  onPeriodChange?: (period: ProcessPeriod) => void;
  /** Staff load and pace over the window. */
  staffPerformance: StaffPerformanceState;
  /** The staff figures load only for their tab, so a person opened from a case asks for them. */
  onStaffDrawerChange?: (open: boolean) => void;
  /** State of each process's live stream; a process missing here has no stream. */
  liveStatus?: Record<string, ProcessActivityConnectionStatus>;
  timeZone?: string;
  /** Opens the hotel's step settings on one step; the settings live in one place, not in the step's detail. */
  onOpenSettings?: (target: ProcessSettingsTarget) => void;
  /** The list of cases of the viewed process, which the host reads from the server. */
  renderCases?: CasesRenderer;
  /** One case in its drawer, which the host reads from the server. */
  renderCase?: CaseRenderer;
  /** The busy hours of the viewed process, which the host reads from the server. */
  renderPeakHours?: PeakHoursRenderer;
  /** Told which tab is shown, so the host can stop work that only another tab needs. */
  onViewChange?: (view: WorkspaceView) => void;
}

export function ProcessWorkspace(props: ProcessWorkspaceProps) {
  const { t } = useConsoleText();
  if (!props.data.processes.length) return <section className={styles.flowCard}>{t('Chưa có quy trình.')}</section>;
  return <WorkspaceContent {...props} />;
}

function WorkspaceContent({
  data,
  initialProcessId,
  toolbar,
  period: hostPeriod,
  onPeriodChange,
  onOpenSettings,
  staffPerformance,
  onStaffDrawerChange,
  liveStatus,
  timeZone,
  renderCases,
  renderCase,
  renderPeakHours,
  onViewChange,
}: ProcessWorkspaceProps) {
  const [processId, setProcessId] = useState(() => startingProcess(data, initialProcessId));
  const process = data.processes.find((item) => item.id === processId) ?? data.processes[0]!;
  const [stageId, setStageId] = useState(process.defaultStageId);
  const [stepId, setStepId] = useState('');
  const [stageMode, setStageMode] = useState<StageMetricMode>('count');
  const [localPeriod, setLocalPeriod] = useState<ProcessPeriod>({ days: 1 });
  const { t, intl } = useConsoleText();
  const formatDuration = (value: number | null | undefined) => durationText(value, t);
  const period = hostPeriod ?? localPeriod;
  const windowDays = period.days;
  const changePeriod = onPeriodChange ?? setLocalPeriod;
  const today = useHotelToday(timeZone ?? 'UTC');
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  const [branchOpen, setBranchOpen] = useState(false);
  /** The whole BPMN drawing in place of the stage rail. */
  const [fullMap, setFullMap] = useState(false);
  const [view, setView] = useState<WorkspaceView>('live');
  const personOf = (id: string | null) => data.staff.find((person) => person.id === id);
  const visitName = (visit: WorkflowVisit) =>
    personOf(visit.staffId)?.name ??
    (visit.actor === 'system'
      ? t('Hệ thống')
      : visit.actor === 'guest'
        ? t('Khách lưu trú')
        : visit.staffId
          ? t('Chưa rõ tên người nhận')
          : visit.assignmentKnown === false
            ? t('Chưa rõ người nhận')
            : t('Chưa phân công'));
  const visitLabel = (visit: WorkflowVisit): string => t('Lượt {0}', caseCode(visit.caseId));

  /** Colour of a live case's clock; a paused case is not judged. */
  const toneOfVisit = (entry: WorkflowVisit) =>
    entry.status === 'paused' ? undefined : statusTone(data.visitStatuses[entry.id]);
  /** A process's steps as the span reads them: the verdict of the runs they finished in it. */
  const periodRows = useMemo(
    () => periodSteps(process, windowDays, process.periodReport?.endDate).steps,
    // Everything periodSteps reads from the process; the live visits are not among them.
    [process.stages, process.dailyRows, process.standards, process.periodReport?.endDate, windowDays],
  );
  const stepRows = rankedSteps(process, periodRows, liveTonesByStep(process.visits, toneOfVisit));
  const stepById = new Map(stepRows.map((row) => [row.stepId, row]));
  const stage = process.stages.find((item) => item.id === stageId) ?? process.stages[0]!;
  const stageStepIds = new Set(stepsOf(stage).map((item) => item.id));
  const stageStepRows = stepRows.filter((row) => stageStepIds.has(row.stepId));
  // One board for the rail and the step drawer. A consumer that is not on screen never holds a move back.
  const drawerElements = useMemo(
    () => (branchOpen ? new Set(stepsOf(stage).flatMap((item) => item.elementIds)) : undefined),
    [branchOpen, stage],
  );
  const motion = useWorkflowTokenMotion(
    process.liveMap,
    process.liveActivity,
    process.liveAvailable !== false,
    process.stages,
    { stagesShown: view === 'live' && !fullMap, elementAnchors: drawerElements },
  );
  const step =
    stepsOf(stage).find((item) => item.id === stepId) ??
    stepsOf(stage).find((item) => process.visits.some((visit) => visit.stepId === item.id)) ??
    stepsOf(stage).find((item) => stepById.get(item.id)?.measured) ??
    stepsOf(stage)[0] ??
    stage;
  /** Late means slow or very slow; a case that is only about to be late is counted apart. */
  const isSlow = (visit: WorkflowVisit) =>
    visit.status !== 'paused' && ['ORANGE', 'RED'].includes(data.visitStatuses[visit.id] ?? '');
  const stepThreshold = data.reports[step.id]?.thresholdSeconds ?? null;
  const stageVisits = process.visits.filter((visit) => visit.stageId === stage.id);
  const observedVisits =
    step.id === stage.id ? stageVisits : stageVisits.filter((current) => current.stepId === step.id);
  const visit = drawer?.kind === 'case' ? process.visits.find((item) => item.caseId === drawer.caseId) : undefined;
  const hasData = data.dataState !== 'empty';
  const known = hasData && process.liveAvailable !== false;
  const windowLabel = periodLabel(period, t);
  const processTitle = t(processChoices.find((choice) => choice.id === process.id)?.label ?? process.name);
  /** Cases the viewed process finished in the viewed span; absent means unmeasured, never zero. */
  const finishedInWindow = process.periodReport
    ? Math.round(periodFigure(process.periodReport.completed, windowDays, 'sum', 'percent').value)
    : undefined;
  const choices = processChoices.flatMap((choice) => {
    const item = data.processes.find((candidate) => candidate.id === choice.id);
    return item ? [{ item, label: t(choice.label) }] : [];
  });
  const liveChoices = hasData ? choices.filter(({ item }) => item.liveAvailable !== false) : [];
  const late = lateCases(
    liveChoices.map(({ item, label }) => ({
      id: item.id,
      label,
      visits: item.visits,
      isSlow,
      stepLabel: (current) => referenceOf(item, current).label,
      ownerName: visitName,
    })),
  );
  // The late-case list follows the viewed process, like the overview beside the process line.
  const processLate = late.filter((entry) => entry.processId === process.id);
  const stepCounts = stepToneCounts(stepRows);
  /** Steps slower than their standard (slow and very slow); the process title carries the count. */
  const slowSteps = slowStepCount(stepCounts);
  // Both go to the case list, which is memoised: the set is rebuilt only when its members change, not on every clock tick.
  const lateIdsKey = process.visits
    .filter(isSlow)
    .map((entry) => entry.caseId)
    .sort()
    .join('\n');
  const lateCaseIds = useMemo(() => new Set(lateIdsKey ? lateIdsKey.split('\n') : []), [lateIdsKey]);
  const stepName = useCallback(
    (elementId: string) => {
      const node = process.liveMap?.nodes.find((item) => item.id === elementId);
      return node ? shortStepName(node.name) : undefined;
    },
    [process.liveMap],
  );
  const standardOf = useCallback(
    (elementId: string) =>
      process.standards?.find((item) => item.stepId === `${process.id}:${elementId}` && item.metric === 'PROCESSING'),
    [process.id, process.standards],
  );
  /** Few measured runs make a mean a poor guide: it is shown with that said, never as if it were firm. */
  const fewSamples = (row?: PeriodStep) => row != null && row.cases < MIN_BASELINE_SAMPLES;
  /**
   * Per stage of the viewed process: cases it holds now, cases it finished in the span, how many of the held ones are
   * late, and how the span reads for its steps. The word explains the colour; a grey stage keeps it as a tooltip.
   */
  const stageFigures = new Map(
    process.stages.map((item) => {
      const held = process.visits.filter((entry) => entry.stageId === item.id);
      const ids = stepsOf(item).map((entry) => entry.id);
      const tone = hasData ? worstTone(ids.map((id) => stepById.get(id)?.tone)) : undefined;
      const hint = !hasData
        ? ''
        : tone
          ? toneWord(tone, t)
          : ids.some((id) => stepById.get(id)?.measured) &&
              !ids.some((id) => stepById.get(id)?.measured?.standardSeconds != null)
            ? t('Chưa có thời gian chuẩn')
            : t('Chưa đủ số liệu');
      const finished = hasData ? stageFinished(ids, stepById) : null;
      const timing = hasData ? stageTiming(ids, stepById) : ({ kind: 'none' } as const);
      return [
        item.id,
        {
          count: held.length,
          finished,
          late: held.filter(isSlow).length,
          tone,
          word: tone ? hint : '',
          hint,
          timing,
        },
      ] as const;
    }),
  );
  /**
   * The line into each stage says how long cases waited before it: the wait of its first step against the waiting
   * standard. Grey, with the reason in words, while either is unknown.
   */
  const measuredSteps = stepRows.flatMap((row) => row.measured ?? []);
  const waitConnectors = Object.fromEntries(
    process.stages.slice(0, -1).map((item, index) => {
      const wait = hasData ? stageWait(process, process.stages[index + 1]!, measuredSteps) : undefined;
      const label =
        wait?.waitSeconds == null
          ? t('Chưa đủ số liệu về thời gian chờ')
          : wait.standardSeconds == null
            ? t('Chờ trung bình {0}, chưa có chuẩn đợi', formatDuration(wait.waitSeconds))
            : t(
                'Chờ trung bình {0}, chuẩn {1} ({2})',
                formatDuration(wait.waitSeconds),
                formatDuration(wait.standardSeconds),
                wait.tone ? toneWord(wait.tone, t) : '',
              );
      return [item.id, { tone: mapTone(wait?.tone), label }] as const;
    }),
  );
  function openLate(item: LateCase) {
    const owner = data.processes.find((entry) => entry.id === item.processId);
    if (owner) openVisit(owner, item.visit);
  }
  function changeProcess(id: string) {
    const next = data.processes.find((item) => item.id === id);
    if (!next) return;
    setProcessId(id);
    setStageId(next.defaultStageId);
    setStepId('');
    setDrawer(null);
    setBranchOpen(false);
  }
  function chooseStage(next: WorkflowStage) {
    setStageId(next.id);
    setStepId('');
  }
  const staffDrawerOpen = drawer?.kind === 'staff';
  useEffect(() => {
    onStaffDrawerChange?.(staffDrawerOpen);
    return () => onStaffDrawerChange?.(false);
  }, [staffDrawerOpen, onStaffDrawerChange]);
  function openStageSteps(id: string) {
    const next = process.stages.find((item) => item.id === id);
    if (!next || stepsOf(next).length === 0) return;
    chooseStage(next);
    setBranchOpen(true);
  }
  function chooseStep(next: WorkflowStep) {
    setStepId(next.id);
  }
  function selectReportStep(id: string) {
    const owner = process.stages.find((item) => item.id === id || stepsOf(item).some((child) => child.id === id));
    if (owner) setStageId(owner.id);
    setStepId(id);
  }
  function openStepDetail(id: string) {
    selectReportStep(id);
    setDrawer({ kind: 'stage' });
  }
  function openVisit(nextProcess: WorkflowProcess, current: WorkflowVisit) {
    setProcessId(nextProcess.id);
    setStageId(current.stageId);
    setStepId(current.stepId ?? '');
    setDrawer({ kind: 'case', caseId: current.caseId });
  }
  function openStaff(id: string, context?: WorkflowVisit) {
    if (!personOf(id)) return;
    if (context) {
      setStageId(context.stageId);
      setStepId(context.stepId ?? '');
    }
    setDrawer({ kind: 'staff', staffId: id });
  }
  function changeView(next: WorkspaceView) {
    setView(next);
    onViewChange?.(next);
    setBranchOpen(false);
    if (next === 'report') {
      setDrawer(null);
      if (!process.dailyRows?.some((row) => row.stepId === step.id)) {
        const measuredStage = process.stages.find((item) =>
          stepsOf(item).some((child) => process.dailyRows?.some((row) => row.stepId === child.id)),
        );
        const measuredStep =
          measuredStage &&
          stepsOf(measuredStage).find((child) => process.dailyRows?.some((row) => row.stepId === child.id));
        if (measuredStage && measuredStep) {
          setStageId(measuredStage.id);
          setStepId(measuredStep.id);
        }
      }
    } else setDrawer(null);
  }

  return (
    <div className={`${styles.page} ${live.toneScale}`}>
      <ProcessLiveHeader
        connected={liveStatus?.[process.id] === 'live'}
        connecting={liveStatus?.[process.id] === 'connecting'}
        period={period}
        today={today}
        onPeriodChange={changePeriod}
        tabs={
          <NavigationTabs
            compact
            label={t('Chọn màn hình xem')}
            value={view}
            options={[
              { value: 'live', label: t('Quy trình'), icon: Workflow },
              { value: 'staff', label: t('Nhân viên'), icon: Users },
              { value: 'report', label: t('Báo cáo'), icon: ListChecks },
            ]}
            onValueChange={changeView}
          />
        }
        picker={
          view !== 'staff' ? (
            <ProcessPicker
              value={process.id}
              items={processChoices.flatMap((choice) => {
                const item = data.processes.find((candidate) => candidate.id === choice.id);
                if (!item) return [];
                const pending = item.liveAvailable !== false && hasData;
                return [
                  {
                    id: item.id,
                    label: t(choice.label),
                    late: pending ? late.filter((entry) => entry.processId === item.id).length : 0,
                  },
                ];
              })}
              onChange={changeProcess}
            />
          ) : undefined
        }
        actions={toolbar}
      />
      {data.notice && (
        <p className={live.notice} role="status">
          {data.notice}
        </p>
      )}
      {view === 'live' && (
        <>
          <ProcessAttention items={processLate} formatDuration={formatDuration} onSelect={openLate} />
        </>
      )}
      {view === 'staff' ? (
        <StaffPerformanceView
          workspace={data}
          state={staffPerformance}
          days={windowDays}
          windowLabel={windowLabel}
          timeZone={timeZone}
        />
      ) : view === 'report' ? (
        <>
          <ProcessPeriodReport
            process={process}
            days={windowDays}
            windowLabel={windowLabel}
            onSelectStep={selectReportStep}
            formatDuration={formatDuration}
            onOpenStep={(stepId) => {
              const next = process.stages.find(
                (item) => item.id === stepId || stepsOf(item).some((child) => child.id === stepId),
              );
              changeView('live');
              if (next) chooseStage(next);
            }}
          />
        </>
      ) : (
        <section className={styles.workspace} aria-label={t('Tổng quan quy trình')}>
          <div className={styles.mainColumn}>
            {view === 'live' && (
              <>
                <ProcessStagePanel
                  title={processTitle}
                  mode={stageMode}
                  onModeChange={setStageMode}
                  slowSteps={slowSteps}
                  onViewSlowSteps={() => setDrawer({ kind: 'steps' })}
                  fullMap={process.liveMap ? fullMap : undefined}
                  onFullMapChange={setFullMap}
                >
                  {fullMap && process.liveMap ? (
                    <ProcessFullMap key={process.id} map={process.liveMap} activity={process.liveActivity} />
                  ) : (
                    <WorkflowActivityRail
                      key={process.id}
                      process={process}
                      motion={motion}
                      label={t('Luồng {0}', process.name)}
                      selectedId={stage.id}
                      connectors={waitConnectors}
                      renderExtra={(item) => {
                        const figure = stageFigures.get(item.id);
                        if (!figure) return null;
                        return (
                          <span
                            className={live.stageFigure}
                            data-tone={figure.tone}
                            data-zero={known && figure.count === 0 && !figure.finished}
                            title={figure.hint || undefined}
                          >
                            {stageMode === 'time' && (
                              <span className={live.stageTime}>
                                {figure.timing.kind === 'slowest' ? (
                                  <>
                                    <strong>{figure.timing.row.label}</strong>
                                    <b>
                                      {formatDuration(figure.timing.measured.meanSeconds)} ·{' '}
                                      {signedPercent(figure.timing.measured.deviation!)}
                                    </b>
                                    <small>
                                      {t('chuẩn {0}', formatDuration(figure.timing.measured.standardSeconds))}
                                      {fewSamples(figure.timing.measured) && ` · ${t('ít mẫu')}`}
                                    </small>
                                  </>
                                ) : (
                                  <small>
                                    {figure.timing.kind === 'noStandard'
                                      ? t('Chưa có thời gian chuẩn')
                                      : t('Chưa có số liệu')}
                                  </small>
                                )}
                              </span>
                            )}
                            {stageMode === 'count' && (
                              <span className={live.stageCounts}>
                                <span>
                                  <b>{figure.finished == null ? '—' : compactCount(figure.finished, intl)}</b>{' '}
                                  {t('đã xong')}
                                </span>
                                <i aria-hidden>·</i>
                                <span>
                                  <b>{known ? compactCount(figure.count, intl) : '—'}</b> {t('đang chạy')}
                                </span>
                              </span>
                            )}
                            {figure.word && <span className={live.stageWord}>{figure.word}</span>}
                            {figure.late > 0 && <em>{t('{0} bị trễ', figure.late)}</em>}
                          </span>
                        );
                      }}
                      items={process.stages.map((item) => ({
                        id: item.id,
                        label: item.label,
                        icon: icons[item.icon],
                        tone: mapTone(stageFigures.get(item.id)?.tone),
                        metrics: [],
                      }))}
                      onSelect={(id) => {
                        const next = process.stages.find((item) => item.id === id);
                        if (next) chooseStage(next);
                      }}
                      onActivate={openStageSteps}
                      onTokenSelect={(id) => {
                        const current = process.visits.find((item) => item.id === id);
                        if (current) openVisit(process, current);
                      }}
                    />
                  )}
                </ProcessStagePanel>
                {renderCases?.({
                  processId: process.id,
                  period,
                  lateCaseIds,
                  stepName,
                  standardOf,
                })}
              </>
            )}
          </div>
          <ProcessOperationsOverview
            process={process}
            known={known}
            toneOf={toneOfVisit}
            completed={finishedInWindow}
            rows={stepRows}
            windowLabel={windowLabel}
            peakHours={renderPeakHours?.({ processId: process.id, period, windowLabel })}
            onViewSteps={() => setDrawer({ kind: 'steps' })}
          />
          {branchOpen && (
            <ProcessStepDetail
              title={stage.label}
              count={known ? t('{0} lượt đang chạy', stageVisits.length) : '—'}
              stepCount={stageStepRows.length}
              steps={
                <ProcessStageSteps
                  rows={stageStepRows}
                  formatDuration={formatDuration}
                  onSelect={(id) => {
                    // The step opens in its own drawer; this one closes first so two overlays never stack.
                    setBranchOpen(false);
                    openStepDetail(id);
                  }}
                />
              }
              onClose={() => setBranchOpen(false)}
            >
              <ProcessBranchGraph
                process={process}
                stage={stage}
                selectedId={step.id}
                toneOf={(id) => stepById.get(id)?.tone}
                doneOf={(id) => stepById.get(id)?.measured?.cases}
                known={known}
                iconOf={(item) => icons[item.icon ?? 'document']}
                onSelect={chooseStep}
                standingByElement={motion.standingByElement}
                moves={motion.elementMoves}
                onMoveEnd={motion.finishElementMove}
                onTokenSelect={(id) => {
                  // A visit opens in its own drawer; the step drawer closes first so two overlays never stack.
                  const current = process.visits.find((item) => item.id === `${process.id}:${id}`);
                  if (!current) return;
                  setBranchOpen(false);
                  openVisit(process, current);
                }}
              />
            </ProcessStepDetail>
          )}
          {drawer?.kind === 'case' &&
            renderCase?.({
              caseId: drawer.caseId,
              processId: process.id,
              processName: processTitle,
              stepName,
              standardOf,
              visit: visit && {
                late: isSlow(visit),
                paused: visit.status === 'paused',
                elapsedSeconds: visit.elapsedSeconds,
                enteredAt: visit.enteredAt,
                person: visitName(visit),
              },
              onOpenStaff: visit && personOf(visit.staffId) ? () => openStaff(visit.staffId!, visit) : undefined,
              onClose: () => setDrawer(null),
            })}
          {drawer?.kind === 'steps' && (
            <DesktopOverlay
              title={t('Hiệu suất các bước')}
              subtitle={`${processTitle} · ${windowLabel.charAt(0).toUpperCase()}${windowLabel.slice(1)}`}
              size="detail"
              bleed
              contentGap={0}
              showClose
              onClose={() => setDrawer(null)}
            >
              <div className={styles.detailBody}>
                <ProcessStepPerformance rows={stepRows} formatDuration={formatDuration} onSelect={openStepDetail} />
              </div>
            </DesktopOverlay>
          )}
          {drawer?.kind === 'staff' && staffPerformance.data && (
            <StaffPersonPanel
              staffId={drawer.staffId}
              performance={staffPerformance.data}
              workspace={data}
              days={windowDays}
              windowLabel={windowLabel}
              timeZone={timeZone}
              onClose={() => setDrawer(null)}
            />
          )}
          {drawer?.kind === 'staff' && !staffPerformance.data && (
            <DesktopOverlay
              size="detail"
              showClose
              title={personOf(drawer.staffId)?.name ?? ''}
              onClose={() => setDrawer(null)}
            >
              <p role={staffPerformance.failed ? 'alert' : 'status'}>
                {staffPerformance.failed ? t('Chưa tải được thông tin nhân viên.') : t('Đang tải thông tin nhân viên…')}
              </p>
            </DesktopOverlay>
          )}
          {drawer?.kind === 'stage' && (
            <ProcessStepDrawer
              title={step.label}
              stageLabel={step.id !== stage.id ? stage.label : undefined}
              row={stepById.get(step.id)}
              running={hasData && process.liveAvailable !== false ? observedVisits.length : null}
              late={
                hasData &&
                process.liveAvailable !== false &&
                observedVisits.every((current) => data.visitStatuses[current.id] != null)
                  ? observedVisits.filter((current) => isSlow(current)).length
                  : null
              }
              thresholdSeconds={stepThreshold}
              windowLabel={windowLabel}
              formatDuration={formatDuration}
              onOpenSettings={
                step.id !== stage.id && step.elementIds.length === 1 && onOpenSettings
                  ? () => onOpenSettings({ processId: process.id, elementId: step.elementIds[0]! })
                  : undefined
              }
              onClose={() => setDrawer(null)}
            >
              {[...observedVisits]
                .sort((a, b) => Number(isSlow(b)) - Number(isSlow(a)))
                .map((current) => (
                  <button
                    type="button"
                    className={styles.personRow}
                    key={current.id}
                    onClick={() => openVisit(process, current)}
                  >
                    <span className={styles.avatar}>
                      {personOf(current.staffId)?.initials ??
                        (current.actor === 'system' ? (
                          <Send size={14} color="$primary" />
                        ) : current.actor === 'guest' ? (
                          <User size={14} color="$primary" />
                        ) : (
                          '?'
                        ))}
                    </span>
                    <span>
                      <strong>{visitLabel(current)}</strong>
                      <small>{visitName(current)}</small>
                    </span>
                    <b className={isSlow(current) ? styles.slowLabel : ''}>
                      {current.status === 'paused' ? t('Tạm dừng') : formatDuration(current.elapsedSeconds)}
                    </b>
                  </button>
                ))}
              {!observedVisits.length && (
                <p>
                  {process.liveAvailable === false
                    ? t('Quy trình này chưa có dữ liệu đang chạy.')
                    : t('Không có lượt nào ở bước này.')}
                </p>
              )}
            </ProcessStepDrawer>
          )}
        </section>
      )}
    </div>
  );
}
