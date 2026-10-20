/**
 * Split at grapheme boundaries using the caller's monotonic layout measurement.
 * Every source character belongs to exactly one page, including boundary whitespace.
 */
export function paginateText(text: string, fits: (candidate: string) => boolean): string[] {
  if (!text || fits(text)) return [text];
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text);
  const offsets = Array.from(segments, (segment) => segment.index);
  offsets.push(text.length);
  const pages: string[] = [];
  let start = 0;
  while (start < offsets.length - 1) {
    // A single grapheme is indivisible. Keep it even when the supplied slot is
    // temporarily smaller than one glyph; never drop characters or stall.
    let end = start + 1;
    let low = end;
    let high = offsets.length - 1;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if (fits(text.slice(offsets[start], offsets[middle]))) {
        end = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    pages.push(text.slice(offsets[start], offsets[end]));
    start = end;
  }
  return pages;
}
