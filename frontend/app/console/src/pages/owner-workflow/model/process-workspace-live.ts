import {
  elementStatuses,
  processStepKind,
  processProcessingClock,
  type ProcessActivity,
  type ProcessMap,
  type ProcessReport,
  type ProcessWorkforce,
} from '@repo/entities/process-map';
import { staffRoleLabel } from '@repo/entities/access';
import { observedStageElements } from './observed-stage-elements';
import { processFlow } from './process-flow';
import { processPhaseName, processPhases, shortStepName } from './process-phase';
import { processStageFlow } from './process-branch';
import { initialsOf } from './staff-performance-view';
import type {
  WorkflowDurationReport,
  WorkflowPeriodReport,
  WorkflowProcess,
  WorkflowStage,
  WorkflowIcon,
  WorkflowWorkspaceData,
} from './process-workspace-model';

export interface WorkflowLiveSource {
  map: ProcessMap;
  activity?: ProcessActivity;
  report?: ProcessReport;
  workforce?: ProcessWorkforce;
  activityReceivedAt?: number;
  reportReceivedAt?: number;
}

const kindIcons: Record<ReturnType<typeof processStepKind>, WorkflowIcon> = {
  system: 'document',
  handover: 'key',
  assign: 'person',
  room: 'bed',
  clean: 'bed',
  approve: 'check',
  verify: 'verify',
  edit: 'document',
  qr: 'document',
  form: 'document',
  guests: 'person',
  route: 'service',
  app: 'document',
  request: 'service',
  payment: 'payment',
  checkout: 'key',
  checkin: 'bed',
  person: 'person',
};

const structures = new WeakMap<ProcessMap, WorkflowStage[]>();
function workflowStages(map: ProcessMap): WorkflowStage[] {
  let cached = structures.get(map);
  if (!cached) {
    const key = (id: string) => `${map.processId}:${id}`;
    const phases = processPhases(map);
    const flow = processFlow(map);
    cached = phases.map((phase) => ({
      id: key(phase.id),
      label: processPhaseName(phase, (message) => message.key),
      icon: kindIcons[processStepKind({ type: 'userTask', name: processPhaseName(phase, (message) => message.key) })],
      elementIds: phase.steps.map(({ node }) => node.id),
      branch: {
        kind: 'sequence',
        steps: phase.steps.map(({ node }) => ({
          id: key(node.id),
          label: shortStepName(node.name) || node.id,
          icon: kindIcons[processStepKind(node)],
          elementIds: [node.id],
        })),
        flowBlocks: processStageFlow(flow, phases, phase.id).blocks,
      },
    }));
    structures.set(map, cached);
  }
  return cached.map((stage) => ({
    ...stage,
    elementIds: [...stage.elementIds],
    branch: { ...stage.branch, steps: [...stage.branch.steps] },
  }));
}

/** What one process shows that does not move with the clock; it is rebuilt only when its sources change. */
interface LiveFixed {
  activity?: ProcessActivity;
  report?: ProcessReport;
  stages: WorkflowStage[];
  stageOfElement: Map<string, WorkflowStage>;
  nodeNames: Map<string, string | null>;
  activeByCase: Map<string, ProcessReport['active'][number]>;
  historyStatuses: WorkflowProcess['historyStatuses'];
  liveActivity: WorkflowProcess['liveActivity'];
  standards: WorkflowProcess['standards'];
  periodReport: WorkflowProcess['periodReport'];
  dailyRows: WorkflowProcess['dailyRows'];
}

const fixedParts = new WeakMap<ProcessMap, LiveFixed>();
const activeKey = (caseId: string, elementId: string, instanceId: unknown) => `${caseId}|${elementId}|${instanceId}`;

function liveFixed(map: ProcessMap, activity: ProcessActivity | undefined, report: ProcessReport | undefined) {
  const cached = fixedParts.get(map);
  if (cached && cached.activity === activity && cached.report === report) return cached;
  const key = (id: string) => `${map.processId}:${id}`;
  const stages = workflowStages(map);
  const nodeNames = new Map(map.nodes.map((node) => [node.id, node.name]));
  // Keep an observed wait at its recorded stage, even when BPMN represents it as an event/gateway.
  const observed = observedStageElements(map, activity, stages);
  for (const [elementId, stageId] of observed) {
    const stage = stages.find((item) => item.id === stageId);
    if (!stage || stage.elementIds.includes(elementId) || !nodeNames.has(elementId)) continue;
    stage.elementIds.push(elementId);
    stage.branch.steps.push({
      id: key(elementId),
      label: shortStepName(nodeNames.get(elementId) ?? null) || 'Chờ chuyển bước',
      icon: 'person',
      elementIds: [elementId],
    });
  }
  const stageOfElement = new Map<string, WorkflowStage>();
  for (const stage of stages)
    for (const elementId of stage.elementIds) if (!stageOfElement.has(elementId)) stageOfElement.set(elementId, stage);
  const activeByCase = new Map<string, ProcessReport['active'][number]>();
  if (report?.available)
    for (const item of report.active) {
      const id = activeKey(item.caseId, item.elementId, item.instanceId);
      if (!activeByCase.has(id)) activeByCase.set(id, item);
    }
  const detection =
    map.analysisEnabled && map.detection?.unlocked && map.detection.processVersion === map.processVersion
      ? map.detection
      : undefined;
  const historyStatuses = detection
    ? Object.fromEntries([
        ...Object.entries(elementStatuses(detection)).map(([id, status]) => [key(id), status]),
        ...stages.flatMap((stage) =>
          Object.entries(
            elementStatuses({
              ...detection,
              transitions: detection.transitions
                .filter((row) => stage.elementIds.includes(row.elementId))
                .map((row) => ({ ...row, elementId: stage.id })),
            }),
          ),
        ),
      ])
    : undefined;
  const built: LiveFixed = {
    activity,
    report,
    stages,
    stageOfElement,
    nodeNames,
    activeByCase,
    historyStatuses,
    liveActivity: activity
      ? {
          ...activity,
          cases: activity.cases.map((item) => ({
            ...item,
            steps: item.steps.map((step) => ({
              ...step,
              status: step.status === 'RUNNING' ? 'ACTIVE' : step.status,
            })),
          })),
        }
      : undefined,
    standards: report?.available
      ? report.standards.map((item) => ({
          stepId: key(item.elementId),
          metric: item.metricType,
          referenceSeconds: item.referenceSeconds,
          warningBands: item.warningBands,
        }))
      : [],
    periodReport: report?.available ? livePeriodReport(report) : undefined,
    dailyRows: report?.available
      ? report.dailyRows.map((row) => ({
          date: row.statDate,
          stepId: key(row.elementId),
          metric: row.metricType,
          count: row.sampleCount,
          totalSeconds: row.totalDurationMs / 1000,
          bandCounts: row.bandCounts,
        }))
      : [],
  };
  fixedParts.set(map, built);
  return built;
}

/** Presentation adapter: it does not infer READY, historical thresholds, staff causality or room identity. */
export function liveWorkflowWorkspace(
  sources: WorkflowLiveSource[],
  notice?: string,
  now?: number,
  formatShift?: (instant: string) => string,
): WorkflowWorkspaceData {
  const reports: WorkflowWorkspaceData['reports'] = {};
  const waitingReports: WorkflowWorkspaceData['reports'] = {};
  const visitStatuses: WorkflowWorkspaceData['visitStatuses'] = {};
  const statuses: WorkflowWorkspaceData['statuses'] = {};
  const allStaff = new Map<string, WorkflowWorkspaceData['staff'][number]>();
  const processes: WorkflowProcess[] = sources
    .map(({ map, activity, report, workforce, activityReceivedAt, reportReceivedAt }) => {
      const key = (id: string) => `${map.processId}:${id}`;
      const fixed = liveFixed(map, activity, report);
      const { stages, stageOfElement, nodeNames, activeByCase } = fixed;
      if (report?.available)
        for (const row of report.rows) {
          const target = row.metricType === 'WAITING' ? waitingReports : reports;
          const value: WorkflowDurationReport = {
            bins: row.durationBins,
            sampleCount: row.sampleCount,
            meanSeconds: row.meanSeconds,
            thresholdSeconds: null,
          };
          target[key(row.elementId)] = value;
        }
      const staff = (workforce?.items ?? [])
        .filter((person) => person.onDuty)
        .map((person) => {
          const value = {
            id: person.id,
            name: person.name,
            initials: initialsOf(person.name),
            role: person.roleCodes.map((code) => staffRoleLabel(code)?.key ?? code).join(', ') || 'Chưa có vai trò',
            shift: person.shiftStartedAt
              ? (formatShift?.(person.shiftStartedAt) ?? person.shiftStartedAt)
              : 'Chưa có giờ bắt đầu',
          };
          allStaff.set(person.id, value);
          return value;
        });
      const visits = (activity?.cases ?? []).flatMap((processCase) => {
        if (!['ACTIVE', 'RUNNING'].includes(processCase.status)) return [];
        return processCase.steps.flatMap((step) => {
          if (!['ACTIVE', 'RUNNING'].includes(step.status) || step.leftAt != null) return [];
          const stage = stageOfElement.get(step.elementId);
          if (!stage) return [];
          const measured = activeByCase.get(activeKey(processCase.caseId, step.elementId, step.instanceId));
          const id = `${map.processId}:${processCase.caseId}:${step.instanceId ?? step.sequence}`;
          const hasLiveClock = step.processingElapsedSeconds != null;
          const thresholdSeconds = hasLiveClock
            ? (step.processingThresholdSeconds ?? null)
            : (measured?.thresholdSeconds ?? null);
          const clock = processProcessingClock({
            elapsedSeconds: hasLiveClock ? step.processingElapsedSeconds! : (measured?.elapsedSeconds ?? null),
            thresholdSeconds,
            paused: step.lifecycle === 'SUSPEND',
            receivedAt: hasLiveClock ? activityReceivedAt : reportReceivedAt,
            now,
          });
          visitStatuses[id] = clock.status;
          return [
            {
              id,
              caseId: processCase.caseId,
              stageId: stage.id,
              enteredAt: step.enteredAt,
              stepId: key(step.elementId),
              staffId: step.assignmentKnown
                ? (step.assigneeId ?? null)
                : (staff.find((person) => person.id === step.actorId)?.id ?? null),
              elapsedSeconds: clock.elapsedSeconds,
              status: step.lifecycle === 'SUSPEND' ? ('paused' as const) : ('active' as const),
              kind: nodeNames.get(step.elementId) ?? step.elementId,
              assignmentKnown: step.assignmentKnown ?? false,
              thresholdSeconds,
            },
          ];
        });
      });
      for (const stage of stages) {
        const active = visits.filter((visit) => visit.stageId === stage.id && visit.status === 'active');
        for (const current of [stage, ...stage.branch.steps]) {
          const own = active.filter((visit) => current.id === stage.id || visit.stepId === current.id);
          const measured = own.map((visit) => visitStatuses[visit.id]);
          statuses[current.id] = measured.some((status) => status === 'RED')
            ? 'RED'
            : measured.length > 0 && measured.every((status) => status === 'GREEN')
              ? 'GREEN'
              : null;
        }
      }
      return {
        id: map.processId,
        historyStatuses: fixed.historyStatuses,
        processVersion: map.processVersion,
        name: map.name,
        stages,
        visits,
        staff,
        defaultStageId:
          stages.find((stage) => visits.some((visit) => visit.stageId === stage.id))?.id ?? stages[0]?.id ?? '',
        liveAvailable: activity !== undefined,
        liveMap: map,
        liveActivity: fixed.liveActivity,
        reportAvailable: report?.available === true,
        reportFrom: report?.available ? report.from : undefined,
        reportUntil: report?.available ? report.until : undefined,
        standards: fixed.standards,
        periodReport: fixed.periodReport,
        dailyRows: fixed.dailyRows,
      };
    })
    .filter((process) => process.stages.length > 0);
  return {
    processes,
    staff: [...allStaff.values()],
    dataState: 'ready',
    observedAt: null,
    reports,
    waitingReports,
    statuses,
    visitStatuses,
    notice,
    workforceComplete: sources.length > 0 && sources.every((source) => source.workforce && !source.workforce.hasNext),
    workforceAvailable: sources.length > 0 && sources.every((source) => source.workforce != null),
    performanceAvailable: processes.some((process) => process.visits.some((visit) => visitStatuses[visit.id] != null)),
  };
}

const DAY_MS = 86_400_000;

/** Completed cases and their summed minutes for each hotel day of the window; days without a case count zero. */
function livePeriodReport(report: ProcessReport): WorkflowPeriodReport | undefined {
  if (!report.endDate) return undefined;
  const length = Math.max(1, Math.ceil((Date.parse(report.until) - Date.parse(report.from)) / DAY_MS));
  const end = Date.parse(`${report.endDate}T00:00:00Z`);
  const byDate = new Map(report.caseDaily.map((row) => [row.statDate, row]));
  const days = Array.from({ length }, (_, index) =>
    new Date(end - (length - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  );
  return {
    endDate: report.endDate,
    completed: days.map((day) => byDate.get(day)?.sampleCount ?? 0),
    caseMinutes: days.map((day) => (byDate.get(day)?.totalDurationMs ?? 0) / 60_000),
  };
}

/** One row per hotel day, step and metric. Exact additive counters are exported, never invented raw samples. */
export function workflowDailyCsv(sources: WorkflowLiveSource[]) {
  const quote = (value: string | number | null) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const header = [
    'process_id',
    'process_version',
    'stat_date',
    'step_id',
    'metric_type',
    'sample_count',
    'total_duration_ms',
    'mean_duration_ms',
    'duration_buckets',
  ];
  return (
    '\uFEFF' +
    [
      header,
      ...sources.flatMap(({ map, report }) =>
        report?.available
          ? report.dailyRows.map((row) => [
              map.processId,
              map.processVersion,
              row.statDate,
              row.elementId,
              row.metricType,
              row.sampleCount,
              row.totalDurationMs,
              row.sampleCount ? row.totalDurationMs / row.sampleCount : null,
              JSON.stringify(
                row.durationBins.map((bin) => ({
                  upper_bound_ms: bin.upperBoundSeconds === null ? null : bin.upperBoundSeconds * 1000,
                  count: bin.count,
                })),
              ),
            ])
          : [],
      ),
    ]
      .map((row) => row.map(quote).join(','))
      .join('\r\n')
  );
}
