import { expect, it } from 'vitest';
import { locate, QualityTracker } from './qr-quality-analysis';
function image(value = 255): ImageData {
  const data = new Uint8ClampedArray(200 * 200 * 4);
  data.fill(value);
  return { data, width: 200, height: 200, colorSpace: 'srgb' };
}
function finders() {
  const result = image();
  // Three QR finder patterns at 3 px/module, version 1 geometry.
  for (const [x, y] of [
    [50, 50],
    [92, 50],
    [50, 92],
  ]) {
    for (let row = 0; row < 21; row++)
      for (let col = 0; col < 21; col++) {
        const r = Math.floor(row / 3),
          c = Math.floor(col / 3);
        const black = r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        const p = ((y! + row) * 200 + x! + col) * 4;
        result.data[p] = result.data[p + 1] = result.data[p + 2] = black ? 0 : 255;
      }
  }
  return result;
}
it('locates three finder patterns in native pixels instead of confusing a blank frame with a QR', () => {
  const located = locate(finders());
  expect(located).not.toBeNull();
  expect(located!.ppm).toBeCloseTo(3);
  expect(located!.x).toBeLessThan(50);
  expect(located!.x + located!.w).toBeGreaterThan(112);
  expect(locate(image())).toBeNull();
});
it('expires tracked QR geometry and does not diagnose occlusion on blank backgrounds', () => {
  const tracker = new QualityTracker();
  expect(tracker.analyze(finders(), 0).located).toBe(true);
  expect(tracker.analyze(image(), 100).tracked).toBe(true);
  const expired = tracker.analyze(image(), 2000);
  expect(expired.box).toBeNull();
  expect(expired.candidate).toBe('search');
  tracker.reset();
  expect(tracker.analyze(image(5), 0).candidate).toBe('dark');
  expect(tracker.analyze(image(5), 1300).reason).toBe('dark');
});
