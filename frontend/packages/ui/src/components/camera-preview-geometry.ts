export interface CameraPoint {
  x: number;
  y: number;
}
export interface CameraDetection {
  corners: ReadonlyArray<CameraPoint>;
  frameWidth: number;
  frameHeight: number;
  mirrored: boolean;
  accepted: boolean;
}

/** Map original video coordinates through centered object-fit: cover, then mirror.
 * Preserve the quadrilateral (including rotation), rather than its bounding box.
 */
export function cameraPreviewCorners(detection: CameraDetection | null, width: number, height: number): CameraPoint[] {
  if (detection && detection.corners.length === 4 && detection.frameWidth > 0 && detection.frameHeight > 0) {
    const scale = Math.max(width / detection.frameWidth, height / detection.frameHeight);
    const dx = (width - detection.frameWidth * scale) / 2;
    const dy = (height - detection.frameHeight * scale) / 2;
    return detection.corners.map(({ x, y }) => ({
      x: detection.mirrored ? width - (x * scale + dx) : x * scale + dx,
      y: y * scale + dy,
    }));
  }
  const side = Math.min(width, height) * 0.8;
  const x = (width - side) / 2,
    y = (height - side) / 2;
  return [
    { x, y },
    { x: x + side, y },
    { x: x + side, y: y + side },
    { x, y: y + side },
  ];
}

export function cameraCornerPath(points: ReadonlyArray<CameraPoint>, index: number): string {
  const point = points[index],
    before = points[(index + 3) % 4],
    after = points[(index + 1) % 4];
  if (!point || !before || !after) return '';
  const towards = (other: CameraPoint) => {
    const distance = Math.hypot(other.x - point.x, other.y - point.y);
    const ratio = distance ? Math.min(24, distance * 0.22) / distance : 0;
    return `${point.x + (other.x - point.x) * ratio},${point.y + (other.y - point.y) * ratio}`;
  };
  return `M${towards(before)} L${point.x},${point.y} L${towards(after)}`;
}
