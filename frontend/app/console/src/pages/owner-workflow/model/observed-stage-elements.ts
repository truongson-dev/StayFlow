import type { ProcessActivity, ProcessCaseStep, ProcessMap } from '@repo/entities/process-map';

type ElementStage = { id: string; elementIds: readonly string[] };
const active = (status: string) => status === 'ACTIVE' || status === 'RUNNING';
const isTransit = (type: string) => type.endsWith('Gateway') || type.endsWith('Event');

/** Unmapped transit nodes inherit a stage only from the case's recorded execution path. */
export function observedStageElements(
  map: ProcessMap,
  activity: ProcessActivity | undefined,
  stages: readonly ElementStage[],
): Map<string, string> {
  const nodes = new Map(map.nodes.map((node) => [node.id, node]));
  const edges = new Map(map.edges.map((edge) => [edge.id, edge]));
  const explicit = new Map<string, Set<string>>();
  for (const stage of stages)
    for (const elementId of stage.elementIds) {
      if (!nodes.has(elementId)) continue;
      const matches = explicit.get(elementId) ?? new Set<string>();
      matches.add(stage.id);
      explicit.set(elementId, matches);
    }
  const result = new Map<string, string>();
  for (const [elementId, matches] of explicit) {
    const stageId = matches.values().next().value;
    if (matches.size === 1 && stageId) result.set(elementId, stageId);
  }

  const observations = new Map<string, { origins: Set<string>; unresolved: boolean }>();
  for (const processCase of activity?.cases ?? []) {
    if (!active(processCase.status)) continue;
    const trace = (step: ProcessCaseStep): Set<string> | undefined => {
      const home = result.get(step.elementId);
      if (home) return new Set([home]);
      const node = nodes.get(step.elementId);
      if (!node || !isTransit(node.type) || step.incomingFlowIds.length === 0) return undefined;
      const origins = new Set<string>();
      for (const flowId of step.incomingFlowIds) {
        const edge = edges.get(flowId);
        if (!edge || edge.targetId !== step.elementId) return undefined;
        const previous = processCase.steps
          .filter((item) => item.elementId === edge.sourceId && item.sequence < step.sequence)
          .sort((left, right) => right.sequence - left.sequence)[0];
        if (!previous) return undefined;
        const earlier = trace(previous);
        if (!earlier) return undefined;
        for (const stageId of earlier) origins.add(stageId);
      }
      return origins;
    };
    for (const step of processCase.steps) {
      const node = nodes.get(step.elementId);
      if (!active(step.status) || !node || !isTransit(node.type) || explicit.has(step.elementId)) continue;
      const observation = observations.get(step.elementId) ?? { origins: new Set<string>(), unresolved: false };
      const origins = trace(step);
      if (!origins || origins.size !== 1) observation.unresolved = true;
      for (const stageId of origins ?? []) observation.origins.add(stageId);
      observations.set(step.elementId, observation);
    }
  }
  for (const [elementId, observation] of observations) {
    const stageId = observation.origins.values().next().value;
    if (!observation.unresolved && observation.origins.size === 1 && stageId) result.set(elementId, stageId);
  }
  return result;
}
