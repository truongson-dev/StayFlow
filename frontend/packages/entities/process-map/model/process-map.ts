import { z } from 'zod';
const id = z.string().min(1).max(1024);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const bounds = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
});
const point = z.object({ x: z.number(), y: z.number() });
/** `type` is the BPMN element local name; unknown kinds must stay drawable, so it is not an enum. */
export const processMapNodeSchema = z.object({
  id,
  type: z.string().min(1),
  name: z.string().nullable(),
  eventDefinition: z.string().nullable(),
  bounds,
  labelBounds: bounds.nullable(),
});
export const processMapEdgeSchema = z.object({
  id,
  sourceId: id,
  targetId: id,
  name: z.string().nullable(),
  waypoints: z.array(point),
  labelBounds: bounds.nullable(),
});
export const transitionStatusSchema = z.enum(['RED', 'ORANGE', 'YELLOW', 'GREEN', 'INSUFFICIENT_DATA']);
export const transitionDetectionSchema = z.object({
  fromElementId: id.nullable(),
  elementId: id,
  status: transitionStatusSchema,
  score: z.number().nullable(),
  confidence: z.number(),
  currentCount: count,
  baselineCount: count,
  currentMedianSeconds: z.number(),
  baselineMedianSeconds: z.number(),
  slowdownRatio: z.number().nullable(),
  delayedCount: count.nullable(),
  reasons: z.array(z.string()),
});
export const processDetectionSchema = z.object({
  processVersion: z.number().int(),
  unlocked: z.boolean(),
  finishedCases: count,
  requiredCases: count,
  transitions: z.array(transitionDetectionSchema),
});
/**
 * `detection` is null while the analysis source cannot answer; the diagram itself is still valid. `analysisEnabled`
 * is false when the installation has no DiFlow at all, so no verdict and no live work will ever come.
 */
export const processMapSchema = z.object({
  processId: id,
  processVersion: z.number().int(),
  name: z.string(),
  nodes: z.array(processMapNodeSchema),
  edges: z.array(processMapEdgeSchema),
  detection: processDetectionSchema.nullable(),
  analysisEnabled: z.boolean(),
});
/** Statuses are DiFlow's words (`ACTIVE`, `COMPLETED`, `ABORTED`; `RUNNING`, `COMPLETED`, `CANCELLED`); an unknown one must not drop the snapshot. */
export const processCaseStepSchema = z.object({
  elementId: id,
  sequence: count,
  incomingFlowIds: z.array(id),
  status: z.string().min(1),
  enteredAt: z.string().min(1),
  /** Local lifecycle evidence at this snapshot, absent on older servers. */
  lifecycle: z.string().nullable().optional(),
  /** Matching StayFlow outbox activity instance, when locally recorded. */
  instanceId: z.string().nullable().optional(),
  /** Completion or abort time from the matching instance; absent while open or unknown. */
  leftAt: z.string().nullable().optional(),
  /** Business task id carried by this activity's outbox facts. */
  taskId: z.string().nullable().optional(),
  /** Explicit assignee id from outbox attributes; never inferred from the event actor. */
  assigneeId: z.string().nullable().optional(),
  /** False when the outbox does not carry a task assignment fact. */
  assignmentKnown: z.boolean().optional(),
  /** Latest event actor of this activity; a guest id is possible, so match it against staff before showing it. */
  actorId: z.string().nullable().optional(),
  /** Server processing clock excludes pauses; unknown on older servers. */
  processingElapsedSeconds: z.number().nonnegative().nullable().optional(),
  /** Frozen at START; do not replace with today's edited policy. */
  processingThresholdSeconds: z.number().positive().nullable().optional(),
});
export const processCaseSchema = z.object({
  caseId: id,
  status: z.string().min(1),
  lastSequence: count,
  steps: z.array(processCaseStepSchema),
});
/** `cases` stand behind the counts; each carries the latest steps so a viewer can replay how it moved. */
export const processActivitySchema = z.object({
  activeTokens: z.record(id, count),
  cases: z.array(processCaseSchema).default([]),
});
export type ProcessMap = z.infer<typeof processMapSchema>;
export type ProcessMapNode = z.infer<typeof processMapNodeSchema>;
export type ProcessMapEdge = z.infer<typeof processMapEdgeSchema>;
export type TransitionStatus = z.infer<typeof transitionStatusSchema>;
export type TransitionDetection = z.infer<typeof transitionDetectionSchema>;
export type ProcessDetection = z.infer<typeof processDetectionSchema>;
export type ProcessActivity = z.infer<typeof processActivitySchema>;
export type ProcessCase = z.infer<typeof processCaseSchema>;
export type ProcessCaseStep = z.infer<typeof processCaseStepSchema>;

const severity: Record<TransitionStatus, number> = { RED: 4, ORANGE: 3, YELLOW: 2, GREEN: 1, INSUFFICIENT_DATA: 0 };
/** Worst transition arriving at each element; a locked detector colors nothing. */
export function elementStatuses(detection: ProcessDetection | null): Record<string, TransitionStatus> {
  const result: Record<string, TransitionStatus> = {};
  if (!detection?.unlocked) return result;
  for (const transition of detection.transitions) {
    const current = result[transition.elementId];
    if (current === undefined || severity[transition.status] > severity[current])
      result[transition.elementId] = transition.status;
  }
  return result;
}
/** Scored transitions, worst first; rows without a score carry no ranking evidence. */
export function rankedTransitions(detection: ProcessDetection | null): TransitionDetection[] {
  if (!detection?.unlocked) return [];
  return detection.transitions
    .filter((transition) => transition.score !== null)
    .sort((left, right) => (right.score ?? 0) - (left.score ?? 0));
}

export type ProcessHeat = 'danger' | 'alert' | 'warning' | 'success';
const heat: Record<TransitionStatus, ProcessHeat | null> = {
  RED: 'danger',
  ORANGE: 'alert',
  YELLOW: 'warning',
  GREEN: 'success',
  INSUFFICIENT_DATA: null,
};
export function transitionHeat(status: TransitionStatus): ProcessHeat | null {
  return heat[status];
}

/** Flows a transition travels: the direct flow, or the shortest route that passes only through gateways. */
export function transitionFlowIds(
  map: Pick<ProcessMap, 'nodes' | 'edges'>,
  fromElementId: string | null,
  elementId: string,
): string[] {
  if (fromElementId === null) return [];
  const gateways = new Set(map.nodes.filter((node) => node.type.endsWith('Gateway')).map((node) => node.id));
  const queue: { at: string; flows: string[] }[] = [{ at: fromElementId, flows: [] }];
  const seen = new Set([fromElementId]);
  for (let step = queue.shift(); step; step = queue.shift()) {
    for (const edge of map.edges.filter((item) => item.sourceId === step.at)) {
      if (edge.targetId === elementId) return [...step.flows, edge.id];
      if (!gateways.has(edge.targetId) || seen.has(edge.targetId)) continue;
      seen.add(edge.targetId);
      queue.push({ at: edge.targetId, flows: [...step.flows, edge.id] });
    }
  }
  return [];
}
/** Heat by node and flow id, worst status winning where transitions share a flow. */
export function processMapHeat(map: ProcessMap): Record<string, ProcessHeat> {
  const worst: Record<string, TransitionStatus> = { ...elementStatuses(map.detection) };
  if (map.detection?.unlocked)
    for (const transition of map.detection.transitions) {
      for (const flowId of transitionFlowIds(map, transition.fromElementId, transition.elementId)) {
        const current = worst[flowId];
        if (current === undefined || severity[transition.status] > severity[current]) worst[flowId] = transition.status;
      }
    }
  return Object.fromEntries(
    Object.entries(worst).flatMap(([id, status]) => {
      const level = heat[status];
      return level ? [[id, level]] : [];
    }),
  );
}

/** `status`, `attentionCount` and `activeCount` are each null while the backend could not get them from DiFlow. */
export const processSummarySchema = z.object({
  processId: id,
  processVersion: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string().nullable(),
  status: transitionStatusSchema.nullable(),
  attentionCount: count.nullable(),
  activeCount: count.nullable(),
});
/** `analysisEnabled` is false when the installation has no DiFlow: every verdict and live count stays null for good. */
export const processSummaryListSchema = z.object({
  items: z.array(processSummarySchema),
  analysisEnabled: z.boolean(),
});
export type ProcessSummary = z.infer<typeof processSummarySchema>;
export type ProcessSummaryList = z.infer<typeof processSummaryListSchema>;
/** How a viewer narrows the list: steps slower than baseline, all steps on pace, or nothing scored yet. */
export type ProcessSummaryGroup = 'attention' | 'healthy' | 'unscored';
export function processSummaryGroup(status: ProcessSummary['status']): ProcessSummaryGroup {
  if (status === 'RED' || status === 'ORANGE' || status === 'YELLOW') return 'attention';
  return status === 'GREEN' ? 'healthy' : 'unscored';
}
const summaryOrder: readonly ProcessSummary['status'][] = [
  'RED',
  'ORANGE',
  'YELLOW',
  'GREEN',
  'INSUFFICIENT_DATA',
  null,
];
/** Vietnamese names are matched without their marks, so "yeu cau" finds "Yêu cầu". */
function searchable(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}
/** The worst process leads; equal verdicts keep a stable name order. */
export function arrangeProcessSummaries(
  items: readonly ProcessSummary[],
  filter: { search?: string; group?: ProcessSummaryGroup } = {},
) {
  const needle = searchable(filter.search ?? '');
  return items
    .filter((item) => !filter.group || processSummaryGroup(item.status) === filter.group)
    .filter(
      (item) => !needle || searchable(`${item.name} ${item.description ?? ''} ${item.processId}`).includes(needle),
    )
    .sort(
      (left, right) =>
        summaryOrder.indexOf(left.status) - summaryOrder.indexOf(right.status) ||
        left.name.localeCompare(right.name, 'vi'),
    );
}
/** Hotel-wide verdict of the listed processes. `worst` and `activeCount` are null while nothing was scored or counted. */
export type ProcessOverview = {
  total: number;
  attention: number;
  healthy: number;
  unscored: number;
  unanswered: number;
  worst: TransitionStatus | null;
  activeCount: number | null;
  leading: ProcessSummary[];
};
/** `leading` holds the worst processes that need a look, at most `limit` of them. */
export function processOverview(items: readonly ProcessSummary[], limit = 2): ProcessOverview {
  const needing = arrangeProcessSummaries(items, { group: 'attention' });
  const counted = items.flatMap((item) => (item.activeCount === null ? [] : [item.activeCount]));
  const healthy = items.filter((item) => processSummaryGroup(item.status) === 'healthy').length;
  return {
    total: items.length,
    attention: needing.length,
    healthy,
    unscored: items.length - needing.length - healthy,
    unanswered: items.filter((item) => item.status === null).length,
    worst: needing[0]?.status ?? (healthy > 0 ? 'GREEN' : null),
    activeCount: counted.length === 0 ? null : counted.reduce((sum, value) => sum + value, 0),
    leading: needing.slice(0, limit),
  };
}
