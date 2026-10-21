import type { ScrollRevealBand } from './form-scroll-context';
import { guideRevealBand, type GuideBox, type GuideViewport } from './onboarding-types';

/** Time for a screen change to mount and lay out its target before it is first measured. */
const measureDelayMs = 50;
/** Time for a jump of the scroll owner to land before the target is measured again. */
const revealSettleMs = 120;
/** How long a target that is missing or unreadable is waited for before the card is shown without a highlight. */
const absentTargetMs = 600;

/** What the native guide can do with one target; each call is bounded by its implementation. */
export interface GuideTargetProbe {
  /** The target's rectangle in the guide's own coordinates, or `null` when it is not there or can not be read. */
  measure: () => Promise<GuideBox | null>;
  /** Asks the target's scroll owner to bring it into the band; `false` when it has none. */
  reveal: (band: ScrollRevealBand) => boolean;
  wait: (ms: number) => Promise<void>;
}

/**
 * The rectangle to highlight for one step. A target the card or the system bars would cover is first scrolled into
 * the free part of the screen by its scroll owner and measured again; a target without a scroll owner is left where
 * it is (the guide then caps the card to the free space beside the settled target). Never waits for more than the budgets above.
 */
export async function settleGuideTarget(
  probe: GuideTargetProbe,
  viewport: GuideViewport,
  cardHeight: number,
): Promise<GuideBox | null> {
  await probe.wait(measureDelayMs);
  const box = await probe.measure();
  if (!box) {
    await probe.wait(absentTargetMs);
    return null;
  }
  const band = guideRevealBand(box, viewport, cardHeight);
  if (!band || !probe.reveal(band)) return box;
  await probe.wait(revealSettleMs);
  return probe.measure();
}
