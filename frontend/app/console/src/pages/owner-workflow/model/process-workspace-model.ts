import type { TransitionStatus, ProcessMap, ProcessActivity } from '@repo/entities/process-map';
import type { ProcessStageBlock } from './process-branch';

export type WorkflowIcon = 'document' | 'person' | 'bed' | 'payment' | 'key' | 'check' | 'service' | 'verify';
export type WorkflowDurationMetric = 'WAITING' | 'PROCESSING';

export interface WorkflowStep {
  id: string;
  label: string;
  elementIds: string[];
  icon?: WorkflowIcon;
}

export interface WorkflowBranch {
  kind: 'sequence' | 'parallel' | 'choice';
  steps: WorkflowStep[];
  ways?: { id: string; label: string; steps: WorkflowStep[]; tone?: 'success' | 'danger' }[];
  joinLabel?: string;
  afterSteps?: WorkflowStep[];
  /** Exact nested BPMN graph for live data; the fixture's simplified branch shape remains optional. */
  flowBlocks?: ProcessStageBlock[];
}

export interface WorkflowStage extends WorkflowStep {
  icon: WorkflowIcon;
  branch: WorkflowBranch;
}

export interface WorkflowVisit {
  id: string;
  caseId: string;
  stageId: string;
  stepId?: string;
  staffId: string | null;
  actor?: 'system' | 'guest';
  elapsedSeconds: number | null;
  status: 'active' | 'paused';
  kind: string;
  assignmentKnown?: boolean;
  thresholdSeconds?: number | null;
  /** Guest and arrival time are shown when the source knows them; absent stays "—". */
  guestName?: string;
  guestType?: string;
  /** Local start time, HH:mm. */
  startedAt?: string;
  /** ISO instant the case entered this step; absent when the source does not say. */
  enteredAt?: string;
}

export interface WorkflowStaff {
  id: string;
  name: string;
  role: string;
  initials: string;
  shift: string;
  /** Cases the person is handling now; absent means unmeasured, never zero. */
  activeCount?: number;
}

export interface WorkflowProcess {
  id: string;
  name: string;
  stages: WorkflowStage[];
  visits: WorkflowVisit[];
  staff: WorkflowStaff[];
  defaultStageId: string;
  processVersion?: number;
  liveAvailable?: boolean;
  liveMap?: ProcessMap;
  liveActivity?: ProcessActivity;
  /** Existing DiFlow historical detector output, separate from live visit threshold results. */
  historyStatuses?: Record<string, TransitionStatus>;
  reportAvailable?: boolean;
  reportFrom?: string;
  reportUntil?: string;
  /** Standard each measured step is judged against; absent or null reference means no standard yet, never zero. */
  standards?: {
    stepId: string;
    metric: WorkflowDurationMetric;
    referenceSeconds: number | null;
    /** Deviation percents where the tone gets worse, ascending. */
    warningBands: number[];
  }[];
  dailyRows?: {
    date: string;
    stepId: string;
    metric: WorkflowDurationMetric;
    count: number;
    totalSeconds: number;
    /** Runs graded into each warning band when they finished; empty while the step had no standard. */
    bandCounts: number[];
  }[];
  /** Period report series; absent means the daily report is the only history. */
  periodReport?: WorkflowPeriodReport;
}

/** Process-level daily series over the last 60 days, oldest first, ending on `endDate`; only a source that counts whole cases fills it. */
export interface WorkflowPeriodReport {
  endDate: string;
  completed: number[];
  /** Minutes all the day's completed cases took together, so a period mean is weighted by cases. */
  caseMinutes: number[];
}

export interface WorkflowDurationReport {
  bins: {
    lowerBoundSeconds: number;
    upperBoundSeconds: number | null;
    count: number;
    tone?: 'primary' | 'warning';
  }[];
  sampleCount: number;
  meanSeconds: number | null;
  thresholdSeconds: number | null;
}

/** Data consumed by the workflow presentation, supplied by the live adapter. */
export interface WorkflowWorkspaceData {
  processes: WorkflowProcess[];
  staff: WorkflowStaff[];
  dataState: 'empty' | 'ready';
  observedAt: string | null;
  /** Processing reports, keyed by globally unique stage or step ID. */
  reports: Record<string, WorkflowDurationReport>;
  /** Waiting reports require READY evidence; absent means unmeasured, never zero. */
  waitingReports?: Record<string, WorkflowDurationReport>;
  /** Heat is derived by the adapter; missing or null means unknown. */
  statuses: Record<string, TransitionStatus | null>;
  /** Keyed by visit ID; missing or null means unknown. */
  visitStatuses: Record<string, TransitionStatus | null>;
  notice?: string;
  workforceComplete?: boolean;
  workforceAvailable?: boolean;
  performanceAvailable?: boolean;
}
