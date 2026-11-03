import { Check, Send, type IconProps } from '@di/ui';
import { BranchGraph, type BranchGraphNode, type BranchGraphEdge, type BranchGraphMove } from '@di/ui/desktop.web';
import type { ProcessStageBlock } from '../model/process-branch';
import { useMemo, type ComponentType } from 'react';
import { useConsoleText } from '@/shared/i18n';
import { caseCode } from '../model/process-case-code';
import { mapTone, type HealthTone } from '../model/process-stage-health';
import { stepsOf } from '../model/process-step-performance';
import type { WorkflowProcess, WorkflowStage, WorkflowStep } from '../model/process-workspace-model';

/** Convert the existing structured flow into presentation nodes; ELK alone determines coordinates and routes. */
export function ProcessBranchGraph({
  process,
  stage,
  selectedId,
  toneOf,
  doneOf,
  known,
  iconOf,
  onSelect,
  standingByElement,
  moves,
  onMoveEnd,
  onTokenSelect,
}: {
  process: WorkflowProcess;
  stage: WorkflowStage;
  selectedId: string;
  /** What a step reads as in the viewed span; absent while it has no verdict. */
  toneOf: (stepId: string) => HealthTone | undefined;
  /** Runs of the step finished in the viewed span; absent means unmeasured. */
  doneOf: (stepId: string) => number | undefined;
  /** Whether live counts exist; unknown figures stay "—" instead of 0. */
  known: boolean;
  iconOf: (step: WorkflowStep) => ComponentType<IconProps>;
  onSelect: (step: WorkflowStep) => void;
  /** Running cases by the BPMN element they stand on, from the board the stage rail also reads. */
  standingByElement: Record<string, { id: string; caseId: string; hue: number; paused: boolean }[]>;
  /** Cases in flight as routes of BPMN elements; the ones that cross this stage's steps are drawn along the edges. */
  moves: readonly { id: string; hue: number; elementIds: readonly string[]; ending: BranchGraphMove['ending'] }[];
  onMoveEnd: (id: string) => void;
  onTokenSelect: (id: string) => void;
}) {
  const { t } = useConsoleText();
  const graph = useMemo(() => {
    const nodes = new Map<string, BranchGraphNode>();
    const edges: BranchGraphEdge[] = [];
    const steps = stepsOf(stage);
    const connect = (from: string[], target: string, label?: string) =>
      from.forEach((source) => {
        if (source !== target) edges.push({ id: `${source}:${target}:${edges.length}`, source, target, label });
      });
    const addStep = (step: WorkflowStep) => {
      nodes.set(step.id, { id: step.id, label: step.label, icon: iconOf(step) });
      return step.id;
    };
    const note = (id: string, label: string, icon: ComponentType<IconProps> = Check) => {
      nodes.set(id, { id, label, icon, selectable: false });
      return id;
    };
    const sequence = (blocks: ProcessStageBlock[], incoming: string[] = [], label?: string): string[] => {
      let tail = incoming;
      for (const block of blocks) {
        if (block.kind === 'step') {
          const step = steps.find((item) => item.elementIds.includes(block.node.id));
          if (!step) continue;
          const id = addStep(step);
          connect(tail, id, label);
          tail = [id];
        } else if (block.kind === 'other') {
          const id = note(
            `other:${block.id}`,
            block.phase?.title.map((part) => part.key).join(' & ') ?? t('Bước ở giai đoạn khác'),
          );
          connect(tail, id, label);
          tail = [id];
        } else {
          const observed = steps.find((item) => item.elementIds.includes(block.id));
          const split = observed
            ? addStep(observed)
            : note(
                `split:${stage.id}:${block.id}`,
                block.question ??
                  (block.choice === 'all'
                    ? t('Làm cùng lúc')
                    : block.choice === 'first'
                      ? t('Chờ cái nào đến trước')
                      : t('Chọn một hướng')),
                Send,
              );
          connect(tail, split, label);
          const joins: { ids: string[]; label?: string }[] = [];
          for (const way of block.ways) {
            const end = sequence(way.blocks, [split], way.label ?? undefined);
            if (way.ending.kind === 'join')
              joins.push({ ids: end, label: way.blocks.length ? undefined : (way.label ?? undefined) });
            else {
              const ending = note(
                `end:${stage.id}:${way.id}`,
                way.ending.kind === 'back'
                  ? t('Quay lại bước trước')
                  : way.ending.kind === 'end'
                    ? t('Hết nhánh này')
                    : t('Chuyển sang: {0}', way.ending.node.name ?? t('bước sau')),
              );
              connect(end, ending, way.blocks.length ? undefined : (way.label ?? undefined));
            }
          }
          if (joins.length) {
            const merge = note(
              `join:${stage.id}:${block.id}`,
              block.choice === 'all' ? t('Chờ đủ các nhánh') : t('Tiếp tục'),
            );
            joins.forEach((join) => connect(join.ids, merge, join.label));
            tail = [merge];
          } else tail = [];
        }
        label = undefined;
      }
      return tail;
    };
    if (stage.branch.flowBlocks) sequence(stage.branch.flowBlocks);
    else {
      let tail: string[] = [];
      const append = (list: WorkflowStep[], initial: string[], label?: string) => {
        let current = initial;
        for (const step of list) {
          const id = addStep(step);
          connect(current, id, label);
          label = undefined;
          current = [id];
        }
        return current;
      };
      tail = append(stage.branch.steps, tail);
      if (stage.branch.ways?.length && stage.branch.joinLabel === undefined && stage.branch.steps.length) {
        // The ways fork straight from the last step and stay open: no decision or merge node is drawn.
        const from = tail;
        for (const way of stage.branch.ways) {
          const first = edges.length;
          append(way.steps, from, way.label);
          if (way.tone && edges[first]) edges[first] = { ...edges[first]!, tone: way.tone };
        }
        tail = [];
      } else if (stage.branch.ways?.length) {
        const split = note(
          `split:${stage.id}`,
          stage.branch.kind === 'parallel' ? t('Làm cùng lúc') : t('Chọn một hướng'),
          Send,
        );
        connect(tail, split);
        const ends = stage.branch.ways.flatMap((way) => append(way.steps, [split], way.label));
        const merge = note(`join:${stage.id}`, stage.branch.joinLabel ?? t('Tiếp tục'));
        connect(ends, merge);
        tail = [merge];
      }
      append(stage.branch.afterSteps ?? [], tail);
    }
    return { nodes: [...nodes.values()], edges, steps };
  }, [stage, iconOf, t]);
  const nodes = graph.nodes.map((node) => {
    const real = node.selectable !== false;
    const stepTone = real ? toneOf(node.id) : undefined;
    const tone = mapTone(stepTone);
    const active = process.visits.filter((visit) => visit.stepId === node.id).length;
    const done = real ? doneOf(node.id) : undefined;
    return {
      ...node,
      tone,
      // A step's cases are the ones standing on any element it covers; notes and joins hold none.
      tokens: real
        ? graph.steps
            .find((item) => item.id === node.id)
            ?.elementIds.flatMap((elementId) => standingByElement[elementId] ?? [])
            .map((token) => ({
              ...token,
              label: t('Xem lượt {0} tại {1}', caseCode(token.caseId), node.label),
            }))
        : undefined,
      metrics: real
        ? [
            {
              label: t('đang làm'),
              value: known ? String(active) : '—',
              tone:
                known && active
                  ? stepTone && stepTone !== 'good'
                    ? ('danger' as const)
                    : ('primary' as const)
                  : ('muted' as const),
            },
            { label: t('đã xong'), value: done == null ? '—' : String(done), tone: 'muted' as const },
          ]
        : undefined,
    };
  });
  // Element routes become node routes; an element no node of this stage covers is simply not on the path.
  const nodeOfElement = new Map(
    graph.steps
      .filter((step) => graph.nodes.some((node) => node.id === step.id))
      .flatMap((step) => step.elementIds.map((elementId) => [elementId, step.id] as const)),
  );
  const nodeMoves = moves.map((move) => ({
    id: move.id,
    hue: move.hue,
    ending: move.ending,
    nodeIds: move.elementIds.flatMap((elementId) => nodeOfElement.get(elementId) ?? []),
  }));
  if (!nodes.length) return <p>{t('Chưa có bước chi tiết cho giai đoạn này.')}</p>;
  return (
    <BranchGraph
      label={t('Các bước bên trong {0}', stage.label)}
      viewportLabels={{ zoom: t('Thu phóng sơ đồ'), zoomIn: t('Phóng to'), zoomOut: t('Thu nhỏ'), fit: t('Vừa khung') }}
      nodes={nodes}
      edges={graph.edges}
      selectedId={selectedId}
      moves={nodeMoves}
      onMoveEnd={onMoveEnd}
      onTokenSelect={onTokenSelect}
      onSelect={(id) => {
        const step = graph.steps.find((item) => item.id === id);
        if (step) onSelect(step);
      }}
    />
  );
}
