import { describe, expect, it } from 'vitest';
import type { ScrollRevealBand } from './form-scroll-context';
import { settleGuideTarget, type GuideTargetProbe } from './onboarding-target';
import { placeGuideCard, guideCardMargin, type GuideBox, type GuideViewport } from './onboarding-types';

const phone: GuideViewport = { width: 393, height: 851, top: 28, bottom: 16 };
const card = 180;

/** A probe that answers the measurements in turn and records what was asked of it, and when, on one timeline. */
function fakeProbe(measurements: (GuideBox | null)[], scrollOwner: boolean) {
  const events: string[] = [];
  const bands: ScrollRevealBand[] = [];
  let reads = 0;
  let elapsed = 0;
  const probe: GuideTargetProbe = {
    measure: async () => {
      events.push('measure');
      return measurements[Math.min(reads++, measurements.length - 1)] ?? null;
    },
    reveal: (band) => {
      events.push('reveal');
      bands.push(band);
      return scrollOwner;
    },
    wait: async (ms) => {
      elapsed += ms;
      events.push(`wait ${ms}`);
    },
  };
  return { probe, events, bands, elapsed: () => elapsed };
}

describe('settling the highlighted target', () => {
  it('measures a target that already stands clear without asking for a scroll', async () => {
    const box = { x: 20, y: 150, width: 353, height: 120 };
    const run = fakeProbe([box], true);
    await expect(settleGuideTarget(run.probe, phone, card)).resolves.toEqual(box);
    expect(run.events).toEqual(['wait 50', 'measure']);
  });

  it('asks the scroll owner to bring an off-screen target into the free band, then measures again', async () => {
    const before = { x: 20, y: 1200, width: 353, height: 120 };
    const after = { x: 20, y: 260, width: 353, height: 120 };
    const run = fakeProbe([before, after], true);
    await expect(settleGuideTarget(run.probe, phone, card)).resolves.toEqual(after);
    // A target below the screen belongs under the top card, so the band starts below it.
    expect(run.bands).toEqual([{ top: 232, bottom: 851 }]);
    expect(run.events).toEqual(['wait 50', 'measure', 'reveal', 'wait 120', 'measure']);
  });

  it('asks for a scroll for a target hidden under the status bar or the card', async () => {
    for (const hidden of [
      { x: 20, y: 4, width: 353, height: 100 },
      { x: 20, y: 400, width: 353, height: 300 },
    ]) {
      const run = fakeProbe([hidden, { ...hidden, y: 100 }], true);
      await settleGuideTarget(run.probe, phone, card);
      expect(run.bands).toHaveLength(1);
    }
  });

  it('leaves a target without a scroll owner where it is and does not wait for it', async () => {
    const box = { x: 20, y: 1200, width: 353, height: 120 };
    const run = fakeProbe([box], false);
    await expect(settleGuideTarget(run.probe, phone, card)).resolves.toEqual(box);
    expect(run.events).toEqual(['wait 50', 'measure', 'reveal']);
  });

  it('gives up on a missing target after one bounded wait', async () => {
    const run = fakeProbe([null], true);
    await expect(settleGuideTarget(run.probe, phone, card)).resolves.toBeNull();
    expect(run.events).toEqual(['wait 50', 'measure', 'wait 600']);
    expect(run.elapsed()).toBe(650);
  });

  it('gives up when the target can not be read after the scroll, and never scrolls twice', async () => {
    const run = fakeProbe([{ x: 20, y: 1200, width: 353, height: 120 }, null], true);
    await expect(settleGuideTarget(run.probe, phone, card)).resolves.toBeNull();
    expect(run.bands).toHaveLength(1);
    expect(run.elapsed()).toBe(170);
  });
});

it('chooses the slot after a tall target settles across the screen midpoint, with no intersection', async () => {
  const before = { x: 20, y: 900, width: 353, height: 450 };
  const after = { ...before, y: 300 };
  const run = fakeProbe([before, after], true);
  const settled = await settleGuideTarget(run.probe, phone, card);
  expect(run.events).toEqual(['wait 50', 'measure', 'reveal', 'wait 120', 'measure']);
  const placed = placeGuideCard(settled, phone, card);
  expect(placed.slot).toBe('bottom');
  const top = phone.height - phone.bottom - guideCardMargin - placed.maxHeight;
  expect(top).toBeGreaterThanOrEqual(after.y + after.height);
  expect(placed.spotlight!.y + placed.spotlight!.height).toBeLessThan(top);
});
