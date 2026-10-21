import { describe, expect, it } from 'vitest';
import {
  guideCardMargin,
  guideCardMaxHeight,
  guideMaxHeight,
  guideRevealBand,
  guideSlot,
  onboardingChapters,
  onboardingProgress,
  placeGuide,
  placeGuideCard,
  visibleGuideTarget,
  type GuideBox,
  type GuideSlot,
  type GuideViewport,
} from './onboarding-types';
describe('guide placement', () => {
  it('centers a welcome without a target', () =>
    expect(placeGuide(null, { width: 1440, height: 900 }, { width: 360, height: 300 })).toEqual({ x: 540, y: 300 }));
  it('places the card beside the right hand extension rail', () => {
    const p = placeGuide(
      { x: 640, y: 740, width: 72, height: 60 },
      { width: 720, height: 900 },
      { width: 340, height: 260 },
    );
    expect(p.x).toBe(284);
    expect(p.y).toBe(628);
  });
  it('keeps all actions inside a narrow and short viewport', () => {
    for (const target of [
      { x: 12, y: 300, width: 296, height: 50 },
      { x: 20, y: 20, width: 100, height: 44 },
    ]) {
      const p = placeGuide(target, { width: 320, height: 480 }, { width: 296, height: 260 });
      expect(p.x).toBeGreaterThanOrEqual(12);
      expect(p.x + 296).toBeLessThanOrEqual(308);
      expect(p.y).toBeGreaterThanOrEqual(12);
      expect(p.y + 260).toBeLessThanOrEqual(468);
    }
  });
});

describe('visible guide targets', () => {
  it('ignores a target removed from either viewport axis', () => {
    const viewport = { width: 320, height: 640 };
    for (const target of [
      { x: 330, y: 100, width: 80, height: 44 },
      { x: -100, y: 100, width: 80, height: 44 },
      { x: 10, y: 650, width: 80, height: 44 },
      { x: 10, y: -50, width: 80, height: 44 },
      { x: 10, y: 100, width: 0, height: 44 },
    ])
      expect(visibleGuideTarget(target, viewport)).toBeNull();
  });
  it('clips a partially visible target to the available window', () => {
    expect(visibleGuideTarget({ x: -10, y: 620, width: 100, height: 44 }, { width: 320, height: 640 })).toEqual({
      x: 0,
      y: 616,
      width: 94,
      height: 24,
    });
  });
});

describe('onboarding chapters', () => {
  const steps = [
    { id: 'overview', targetId: 'rooms', title: 'Overview', description: '', chapter: { id: 'stay', title: 'Stays' } },
    { id: 'arrival', targetId: 'rooms', title: 'Arrival', description: '', chapter: { id: 'stay', title: 'Stays' } },
    { id: 'tasks', title: 'Tasks', description: '', chapter: { id: 'work', title: 'Work' } },
  ];
  it('selects the first permitted step of each chapter', () => {
    expect(onboardingChapters(steps)).toEqual([
      { id: 'stay', title: 'Stays', position: 0, count: 2 },
      { id: 'work', title: 'Work', position: 2, count: 1 },
    ]);
    expect(onboardingChapters(steps.slice(1))).toEqual([
      { id: 'stay', title: 'Stays', position: 0, count: 1 },
      { id: 'work', title: 'Work', position: 1, count: 1 },
    ]);
  });
  it('reports local chapter progress after permission filtering', () => {
    expect(onboardingProgress(steps, 1)).toEqual({ position: 1, count: 2 });
    expect(onboardingProgress(steps, 2)).toEqual({ position: 0, count: 1 });
    expect(onboardingProgress(steps.slice(1), 0)).toEqual({ position: 0, count: 1 });
  });
  it('retains the original ungrouped progress contract', () => {
    const legacy = [{ id: 'legacy', title: 'Legacy', description: '' }];
    expect(onboardingChapters(legacy)).toEqual([]);
    expect(onboardingProgress(legacy, 0)).toEqual({ position: 0, count: 1 });
  });
});

describe('guide height with readonly examples', () => {
  it('preserves room for the highlighted control in a narrow viewport', () => {
    expect(guideMaxHeight({ x: 8, y: 180, width: 304, height: 52 }, { width: 320, height: 640 }, 296)).toBe(380);
  });
  it('uses the viewport height when the card fits beside a target', () => {
    expect(guideMaxHeight({ x: 8, y: 180, width: 100, height: 52 }, { width: 1440, height: 900 }, 360)).toBe(876);
  });
});

describe('broad workspace guide context', () => {
  const viewport = { width: 1440, height: 1000 };
  const workspace = { x: 236, y: 144, width: 1188, height: 848 };
  it('keeps the complete readable card inside the large highlighted workspace', () => {
    expect(guideMaxHeight(workspace, viewport, 360)).toBe(976);
    expect(placeGuide(workspace, viewport, { width: 360, height: 460 })).toEqual({ x: 540, y: 270 });
  });
  it('prioritizes readable text when no side of a small control has enough room', () => {
    expect(guideMaxHeight({ x: 8, y: 280, width: 304, height: 52 }, { width: 320, height: 640 }, 296)).toBe(320);
    expect(guideMaxHeight({ x: 8, y: 130, width: 304, height: 52 }, { width: 320, height: 320 }, 296)).toBe(296);
  });
});

describe('the compact native card', () => {
  // A 393 x 851 Android phone with a 28 high status bar and a 16 high gesture bar.
  const phone: GuideViewport = { width: 393, height: 851, top: 28, bottom: 16 };
  const card = 180;
  /** The rows the card occupies, as the layout puts it: against the bar on its side, inside the card margin. */
  const cardRows = (slot: GuideSlot, cardHeight = card) =>
    slot === 'bottom'
      ? {
          top: phone.height - phone.bottom - guideCardMargin - cardHeight,
          bottom: phone.height - phone.bottom - guideCardMargin,
        }
      : { top: phone.top + guideCardMargin, bottom: phone.top + guideCardMargin + cardHeight };
  const overlap = (box: GuideBox, rows: { top: number; bottom: number }) =>
    box.y < rows.bottom && box.y + box.height > rows.top;

  it('is capped at a third of the screen', () => {
    expect(guideCardMaxHeight(851)).toBe(283);
    expect(guideCardMaxHeight(640)).toBe(213);
  });

  it('sits at the bottom, and moves to the top only for a target wholly in the lower half', () => {
    expect(guideSlot(null, 851)).toBe('bottom');
    expect(guideSlot({ x: 0, y: 120, width: 393, height: 100 }, 851)).toBe('bottom');
    // Starts above the middle although it reaches below it: not "in the lower half".
    expect(guideSlot({ x: 0, y: 400, width: 393, height: 300 }, 851)).toBe('bottom');
    expect(guideSlot({ x: 0, y: 425.5, width: 393, height: 100 }, 851)).toBe('top');
    // The bottom navigation bar.
    expect(guideSlot({ x: 0, y: 787, width: 79, height: 64 }, 851)).toBe('top');
  });

  it('puts the card on the other side of a bottom navigation item and keeps the item highlighted whole', () => {
    const home = { x: 0, y: 787, width: 79, height: 64 };
    const placed = placeGuideCard(home, phone, card);
    expect(placed.slot).toBe('top');
    expect(placed.spotlight).toEqual(visibleGuideTarget(home, phone));
  });

  it('never lets the highlight reach under the card, wherever the target is and however tall the card', () => {
    for (const cardHeight of [120, card, 283, 500]) {
      for (const height of [40, 120, 300, 500, 760]) {
        for (let y = -100; y <= 900; y += 17) {
          const placed = placeGuideCard({ x: 20, y, width: 353, height }, phone, cardHeight);
          if (placed.spotlight && placed.maxHeight > 0)
            expect(overlap(placed.spotlight, cardRows(placed.slot, placed.maxHeight))).toBe(false);
        }
      }
    }
  });

  it('caps the card instead of trimming a tall target to hide an intersection', () => {
    // A whole list: from under the header to the bottom bar.
    const list = { x: 0, y: 90, width: 393, height: 700 };
    const placed = placeGuideCard(list, phone, card);
    expect(placed.slot).toBe('bottom');
    expect(placed.spotlight?.y).toBe(86);
    expect(placed.spotlight).toEqual(visibleGuideTarget(list, phone));
    expect(placed.spotlight!.y + placed.spotlight!.height).toBe(cardRows('bottom', placed.maxHeight).top - 12);
  });

  it('highlights nothing for a target off the screen, or for a step without one', () => {
    expect(placeGuideCard({ x: 0, y: 2000, width: 393, height: 40 }, phone, card)).toEqual({
      slot: 'top',
      spotlight: null,
      maxHeight: card,
    });
    expect(placeGuideCard(null, phone, card)).toEqual({ slot: 'bottom', spotlight: null, maxHeight: card });
  });

  it('asks for a scroll only when the target is under the card or a system bar', () => {
    // In the clear: nothing to do.
    expect(guideRevealBand({ x: 0, y: 150, width: 393, height: 120 }, phone, card)).toBeNull();
    expect(guideRevealBand({ x: 0, y: 787, width: 79, height: 64 }, phone, card)).toBeNull();
    // Below the screen: it belongs under a top card, between that card and the bottom edge.
    expect(guideRevealBand({ x: 0, y: 900, width: 393, height: 120 }, phone, card)).toEqual({ top: 232, bottom: 851 });
    // Above the screen, or under the status bar: between the bar and the bottom card.
    expect(guideRevealBand({ x: 0, y: -60, width: 393, height: 120 }, phone, card)).toEqual({ top: 28, bottom: 631 });
    expect(guideRevealBand({ x: 0, y: 10, width: 393, height: 120 }, phone, card)).toEqual({ top: 28, bottom: 631 });
    // In the rows of the bottom card although it starts in the upper half.
    expect(guideRevealBand({ x: 0, y: 400, width: 393, height: 300 }, phone, card)).toEqual({ top: 28, bottom: 631 });
    // The same target one pixel clear of the card is left where it is.
    expect(guideRevealBand({ x: 0, y: 400, width: 393, height: 227 }, phone, card)).toBeNull();
  });
});
