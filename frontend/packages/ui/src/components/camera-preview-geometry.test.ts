import { describe, expect, it } from 'vitest';
import { cameraPreviewCorners, type CameraDetection } from './camera-preview-geometry';

describe('QR video-to-preview mapping', () => {
  const detection: CameraDetection = {
    frameWidth: 1920,
    frameHeight: 1080,
    accepted: true,
    mirrored: false,
    corners: [
      { x: 840, y: 300 },
      { x: 1200, y: 420 },
      { x: 1080, y: 780 },
      { x: 720, y: 660 },
    ],
  };
  it('maps a rotated QR through a cropped portrait preview without flattening its corners', () => {
    const expected = [
      [126.6667, 133.3333],
      [286.6667, 186.6667],
      [233.3333, 346.6667],
      [73.3333, 293.3333],
    ];
    cameraPreviewCorners(detection, 360, 480).forEach((point, index) => {
      expect(point.x).toBeCloseTo(expected[index]![0]!, 3);
      expect(point.y).toBeCloseTo(expected[index]![1]!, 3);
    });
  });
  it('mirrors only the display X coordinate and recalculates for landscape resize', () => {
    const normal = cameraPreviewCorners(detection, 640, 360);
    const mirrored = cameraPreviewCorners({ ...detection, mirrored: true }, 640, 360);
    normal.forEach((p, i) => {
      expect(mirrored[i]!.x).toBeCloseTo(640 - p.x);
      expect(mirrored[i]!.y).toBeCloseTo(p.y);
    });
    expect(normal[0]!.x).toBeCloseTo(280);
    expect(normal[0]!.y).toBeCloseTo(100);
  });
  it('returns a centered guide when detection is lost', () => {
    expect(cameraPreviewCorners(null, 300, 400)).toEqual([
      { x: 30, y: 80 },
      { x: 270, y: 80 },
      { x: 270, y: 320 },
      { x: 30, y: 320 },
    ]);
  });
});
