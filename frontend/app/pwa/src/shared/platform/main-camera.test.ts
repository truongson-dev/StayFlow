import { expect, it } from 'vitest';
import { cameraRank, selectMainCamera } from './main-camera';
const device = (deviceId: string, label: string) => ({ deviceId, label, kind: 'videoinput' }) as MediaDeviceInfo;
it('chooses the rear main wide sensor over front, ultrawide, telephoto and virtual cameras', () => {
  const main = device('main', 'Back Wide Camera');
  expect(
    selectMainCamera(
      [
        device('front', 'Front Camera'),
        device('ultra', 'Back Ultra Wide Camera'),
        device('tele', 'Back Telephoto Camera'),
        device('virtual', 'Back Triple Camera'),
        main,
      ],
      'ultra',
    ),
  ).toBe(main);
  expect(cameraRank('Camera sau chính')).toBeGreaterThan(cameraRank('Camera sau'));
});
it('does not guess a physical sensor from camera numbering or ambiguous labels', () => {
  expect(selectMainCamera([device('0', 'camera 0'), device('1', 'camera 1')], '1')).toBeNull();
  const a = device('a', 'Back Camera'),
    b = device('b', 'Back Camera');
  expect(selectMainCamera([a, b])).toBeNull();
  expect(selectMainCamera([a, b], 'b')).toBe(b);
});
