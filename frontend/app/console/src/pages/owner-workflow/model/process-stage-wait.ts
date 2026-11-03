import { toneAgainstStandard, type HealthTone } from './process-stage-health';
import type { PeriodStep } from './process-step-performance';
import type { WorkflowProcess, WorkflowStage } from './process-workspace-model';

export interface StageWait {
  /** The step the case waits for before the stage starts. */
  stepId: string;
  /** Mean seconds the step waited for a taker in the span; null when the source measured none. */
  waitSeconds: number | null;
  /** Waiting standard DiFlow gave the step; null when it has none. Never taken from the processing standard. */
  standardSeconds: number | null;
  /** Mean wait against the waiting standard; absent unless both exist. */
  tone?: HealthTone;
}

/**
 * How long cases wait before a stage starts: the first step of the stage, its mean waiting in the span against the
 * waiting (WAITING) standard of that step. Absent when the stage has no step to wait for.
 */
export function stageWait(
  process: Pick<WorkflowProcess, 'standards'>,
  stage: Pick<WorkflowStage, 'branch'>,
  steps: Pick<PeriodStep, 'stepId' | 'waitSeconds'>[],
): StageWait | undefined {
  const first = stage.branch.steps[0];
  if (!first) return undefined;
  const waitSeconds = steps.find((step) => step.stepId === first.id)?.waitSeconds ?? null;
  const standard = process.standards?.find((item) => item.stepId === first.id && item.metric === 'WAITING');
  return {
    stepId: first.id,
    waitSeconds,
    standardSeconds: standard?.referenceSeconds ?? null,
    tone: waitSeconds == null ? undefined : toneAgainstStandard(waitSeconds, standard),
  };
}
