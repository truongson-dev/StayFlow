import { stepScaleShare } from '../model/process-step-groups';
import type { PeriodStep } from '../model/process-step-performance';
import live from './process-live.module.css';

/** How long a step takes against its standard, the tick across the track being the standard. */
export function StepBullet({ step }: { step: PeriodStep }) {
  const share = stepScaleShare(step);
  if (share == null) return null;
  return (
    <span className={live.bullet} data-tone={step.tone} aria-hidden="true">
      <i style={{ width: `${share}%` }} />
    </span>
  );
}
