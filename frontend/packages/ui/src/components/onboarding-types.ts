import type { ScrollRevealBand } from './form-scroll-context';

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  chapter?: { id: string; title: string };
  targetId?: string;
  /** Web-only descendant of the anchor; native retains the measured anchor. */
  targetSelector?: string;
  example?: { rows: readonly { label: string; value: string }[]; note?: string };
}
export interface OnboardingGuideProps {
  position: number | null;
  steps: readonly OnboardingStep[];
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onComplete: () => void;
  onPause?: () => void;
  onSelectStep?: (position: number) => void;
  onResume?: () => void;
  resumePosition?: number | null;
}
/** Chapters are listed once at their first permitted step, preserving the app's order. */
export function onboardingChapters(steps: readonly OnboardingStep[]) {
  const chapters = new Map<string, { id: string; title: string; position: number; count: number }>();
  steps.forEach((step, position) => {
    if (!step.chapter) return;
    const chapter = chapters.get(step.chapter.id);
    if (chapter) chapter.count++;
    else chapters.set(step.chapter.id, { ...step.chapter, position, count: 1 });
  });
  return Array.from(chapters.values());
}
export function onboardingProgress(steps: readonly OnboardingStep[], position: number) {
  const chapter = steps[position]?.chapter;
  if (!chapter) return { position, count: steps.length };
  const positions = steps.flatMap((step, index) => (step.chapter?.id === chapter.id ? [index] : []));
  return { position: positions.indexOf(position), count: positions.length };
}
export interface GuideBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** The outline stands this far outside the target on every side. */
const guideHighlightPadding = 4;
/** A partially visible target is outlined only inside the app viewport. */
export function visibleGuideTarget(
  target: GuideBox | null,
  viewport: { width: number; height: number },
): GuideBox | null {
  if (
    !target ||
    target.width <= 0 ||
    target.height <= 0 ||
    target.x + target.width <= 0 ||
    target.y + target.height <= 0 ||
    target.x >= viewport.width ||
    target.y >= viewport.height
  )
    return null;
  const x = Math.max(0, target.x - guideHighlightPadding);
  const y = Math.max(0, target.y - guideHighlightPadding);
  return {
    x,
    y,
    width: Math.min(viewport.width, target.x + target.width + guideHighlightPadding) - x,
    height: Math.min(viewport.height, target.y + target.height + guideHighlightPadding) - y,
  };
}
function isContextTarget(target: GuideBox, viewport: { width: number; height: number }) {
  return target.width >= viewport.width * 0.6 && target.height >= viewport.height * 0.6;
}
/** Reserve space around small controls; a broad workspace remains context behind a readable card. */
export function guideMaxHeight(
  target: GuideBox | null,
  viewport: { width: number; height: number },
  cardWidth: number,
) {
  const maximum = Math.max(0, viewport.height - 24);
  if (
    !target ||
    isContextTarget(target, viewport) ||
    target.x + target.width + 16 + cardWidth <= viewport.width - 12 ||
    target.x - 16 - cardWidth >= 12
  )
    return maximum;
  const available = Math.max(target.y - 28, viewport.height - target.y - target.height - 28);
  return Math.min(maximum, Math.max(320, available));
}
export function placeGuide(
  target: GuideBox | null,
  viewport: { width: number; height: number },
  card: { width: number; height: number },
) {
  const margin = 12,
    gap = 16;
  const clampX = (x: number) => Math.max(margin, Math.min(x, viewport.width - card.width - margin));
  const clampY = (y: number) => Math.max(margin, Math.min(y, viewport.height - card.height - margin));
  if (!target || isContextTarget(target, viewport))
    return { x: clampX((viewport.width - card.width) / 2), y: clampY((viewport.height - card.height) / 2) };
  if (target.x + target.width + gap + card.width <= viewport.width - margin)
    return { x: target.x + target.width + gap, y: clampY(target.y) };
  if (target.x - gap - card.width >= margin) return { x: target.x - gap - card.width, y: clampY(target.y) };
  return {
    x: clampX(target.x),
    y: clampY(
      target.y + target.height + gap + card.height <= viewport.height - margin
        ? target.y + target.height + gap
        : target.y - gap - card.height,
    ),
  };
}

/** The native screen: its size and the system bars (safe-area insets) the card keeps clear of. */
export interface GuideViewport {
  width: number;
  height: number;
  top: number;
  bottom: number;
}
export type GuideSlot = 'top' | 'bottom';
/** The compact native card keeps this far from the screen edge and from the highlighted target. */
export const guideCardMargin = 12;
const guideCardClearance = 12;
/** The compact native card, topic list included, never takes more than a third of the screen. */
export function guideCardMaxHeight(viewportHeight: number) {
  return Math.floor(viewportHeight / 3);
}
/** The card sits at the bottom and moves to the top only when the target lies wholly in the lower half. */
export function guideSlot(target: GuideBox | null, viewportHeight: number): GuideSlot {
  return target && target.y >= viewportHeight / 2 ? 'top' : 'bottom';
}
/** The band of the screen the card leaves free: a target inside it can never be under the card. */
function guideFreeBand(slot: GuideSlot, viewport: GuideViewport, cardHeight: number): ScrollRevealBand {
  const taken = guideCardMargin + cardHeight + guideCardClearance;
  return slot === 'bottom'
    ? { top: viewport.top, bottom: viewport.height - viewport.bottom - taken }
    : { top: viewport.top + taken, bottom: viewport.height };
}
/** Place against the settled target, capping the card to the free space on its chosen side. */
export function placeGuideCard(
  target: GuideBox | null,
  viewport: GuideViewport,
  cardHeight: number,
): { slot: GuideSlot; spotlight: GuideBox | null; maxHeight: number } {
  const slot = guideSlot(target, viewport.height);
  const spotlight = visibleGuideTarget(target, viewport);
  const available = !spotlight
    ? viewport.height - viewport.top - viewport.bottom - 2 * guideCardMargin
    : slot === 'bottom'
      ? viewport.height - viewport.bottom - guideCardMargin - spotlight.y - spotlight.height - guideCardClearance
      : spotlight.y - viewport.top - guideCardMargin - guideCardClearance;
  return { slot, spotlight, maxHeight: Math.max(0, Math.min(cardHeight, available)) };
}
/** The window band to scroll the target into, or `null` when it already stands clear of the card and the bars. */
export function guideRevealBand(
  target: GuideBox,
  viewport: GuideViewport,
  cardHeight: number,
): ScrollRevealBand | null {
  const free = guideFreeBand(guideSlot(target, viewport.height), viewport, cardHeight);
  return target.y >= free.top && target.y + target.height <= free.bottom ? null : free;
}
