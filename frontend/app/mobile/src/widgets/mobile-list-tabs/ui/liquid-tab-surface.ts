export const liquidTabPressStyle = { backgroundColor: 'transparent', opacity: 0.82, scale: 0.98 } as const;

export function liquidTabSurfaceAsset(width: number, height: number, fill: string, shoulder = 32, top = 3) {
  const h = height;
  const delta = h - top;
  const bFlare = shoulder * 0.56;
  const tRadius = shoulder * 0.44;
  const yMid = top + delta * 0.48;

  // Left shoulder:
  // 1. Bottom concave fillet: from (0, h) to (bFlare, yMid)
  const p1x = (bFlare * 0.55).toFixed(1);
  const p1y = h;
  const p2x = (bFlare * 0.86).toFixed(1);
  const p2y = (yMid + (h - yMid) * 0.38).toFixed(1);
  const p3x = bFlare.toFixed(1);
  const p3y = yMid.toFixed(1);

  // 2. Top convex corner: from (bFlare, yMid) to (shoulder, top)
  const dx = bFlare - Number(p2x);
  const dy = yMid - Number(p2y);
  const p4x = (bFlare + dx * 0.85).toFixed(1);
  const p4y = (yMid + dy * 0.85).toFixed(1);
  const p5x = (shoulder - tRadius * 0.55).toFixed(1);
  const p5y = top;
  const p6x = shoulder.toFixed(1);
  const p6y = top;

  const leftShoulderPath = `C${p1x} ${p1y} ${p2x} ${p2y} ${p3x} ${p3y} C${p4x} ${p4y} ${p5x} ${p5y} ${p6x} ${p6y}`;

  // Right shoulder (mirrored):
  // 1. Top convex corner: from (width - shoulder, top) to (width - bFlare, yMid)
  const rp1x = (width - shoulder + tRadius * 0.55).toFixed(1);
  const rp1y = top;
  const rp2x = (width - bFlare - dx * 0.85).toFixed(1);
  const rp2y = (yMid + dy * 0.85).toFixed(1);
  const rp3x = (width - bFlare).toFixed(1);
  const rp3y = yMid.toFixed(1);

  // 2. Bottom concave fillet: from (width - bFlare, yMid) to (width, h)
  const rp4x = (width - bFlare * 0.86).toFixed(1);
  const rp4y = (yMid + (h - yMid) * 0.38).toFixed(1);
  const rp5x = (width - bFlare * 0.55).toFixed(1);
  const rp5y = h;
  const rp6x = width.toFixed(1);
  const rp6y = h;

  const rightShoulderPath = `C${rp1x} ${rp1y} ${rp2x} ${rp2y} ${rp3x} ${rp3y} C${rp4x} ${rp4y} ${rp5x} ${rp5y} ${rp6x} ${rp6y}`;

  const path = [`M0 ${h}`, leftShoulderPath, `H${(width - shoulder).toFixed(1)}`, rightShoulderPath, 'Z'].join(' ');

  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${path}" fill="${fill}"/></svg>`;

  return {
    width,
    height,
    xml,
    uri: `data:image/svg+xml,${encodeURIComponent(xml)}`,
  };
}
