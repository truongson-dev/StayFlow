import { expect, it } from 'vitest';
import { keyboardRevealOffset } from './dialog-keyboard';

it('scrolls the focused note and the hint under it above the pinned footer (R7-android-06)', () => {
  // The note ends at 520 in a 300 high scroll area with a 64 high footer: show 520 + 64 at the bottom edge.
  expect(keyboardRevealOffset({ fieldTop: 420, fieldHeight: 100, margin: 64, viewport: 300, offset: 0 })).toBe(284);
  // Already in view with its margin: no jump.
  expect(keyboardRevealOffset({ fieldTop: 420, fieldHeight: 100, margin: 64, viewport: 300, offset: 290 })).toBeNull();
  // A field taller than the space keeps its top in view rather than its margin.
  expect(keyboardRevealOffset({ fieldTop: 420, fieldHeight: 260, margin: 64, viewport: 300, offset: 0 })).toBe(420);
  // A field above the scrolled area comes back down to its top.
  expect(keyboardRevealOffset({ fieldTop: 40, fieldHeight: 60, margin: 64, viewport: 300, offset: 200 })).toBe(0);
  // Nothing measured yet.
  expect(keyboardRevealOffset({ fieldTop: 420, fieldHeight: 100, margin: 64, viewport: 0, offset: 0 })).toBeNull();
});

it('keeps the field clear of something drawn over the top of the scroll area (the onboarding guide card)', () => {
  // A field taller than the space: its top lands under a 120 high card, not at the edge of the area.
  expect(
    keyboardRevealOffset({ fieldTop: 900, fieldHeight: 800, margin: 0, marginTop: 120, viewport: 600, offset: 0 }),
  ).toBe(780);
  expect(keyboardRevealOffset({ fieldTop: 900, fieldHeight: 800, margin: 0, viewport: 600, offset: 0 })).toBe(900);
  // A field in the strip under the card counts as covered although it is on screen: it moves clear of it.
  expect(
    keyboardRevealOffset({ fieldTop: 480, fieldHeight: 100, margin: 0, marginTop: 120, viewport: 600, offset: 400 }),
  ).toBe(0);
  expect(keyboardRevealOffset({ fieldTop: 480, fieldHeight: 100, margin: 0, viewport: 600, offset: 400 })).toBeNull();
  // A field already below the card stays.
  expect(
    keyboardRevealOffset({ fieldTop: 560, fieldHeight: 100, margin: 0, marginTop: 120, viewport: 600, offset: 400 }),
  ).toBeNull();
});
