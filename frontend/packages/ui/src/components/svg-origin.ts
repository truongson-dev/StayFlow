const viewBoxPattern = /\bviewBox=(["'])\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*\1/;

/**
 * Penpot exports keep their document coordinates, so a 12 px icon arrives as `viewBox="1443 6619 12 12"` with
 * oversized, matrix-transformed frame rects. react-native-svg on Android draws such artwork partly or shifted, and
 * differently from one instance to the next. Moving the origin into a translate group draws the same picture from
 * `0 0`, which it renders whole. Artwork already at the origin is returned unchanged.
 */
export function originViewBox(xml: string): string {
  const start = xml.indexOf('<svg');
  const open = start < 0 ? -1 : xml.indexOf('>', start);
  const close = xml.lastIndexOf('</svg>');
  if (open < 0 || close < open) return xml;
  const root = xml.slice(start, open);
  const box = viewBoxPattern.exec(root);
  if (!box) return xml;
  const [, quote, minX, minY, width, height] = box;
  const x = Number(minX);
  const y = Number(minY);
  if (x === 0 && y === 0) return xml;
  const tag = root.replace(box[0], `viewBox=${quote}0 0 ${width} ${height}${quote}`);
  return (
    xml.slice(0, start) +
    tag +
    `><g transform="translate(${-x} ${-y})">` +
    xml.slice(open + 1, close) +
    '</g>' +
    xml.slice(close)
  );
}
