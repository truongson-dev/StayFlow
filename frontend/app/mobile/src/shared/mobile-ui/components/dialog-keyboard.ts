/**
 * Where a dialog's scroll area should move so the focused field, and the line after it (a hint such as "Sau khi hoàn
 * thành…"), sit above the pinned footer while the keyboard is open (R7-android-06). [margin] is the footer's height:
 * that much content under the field stays in view; [marginTop] is the same for something drawn over the top of the
 * scroll area. The field's top never scrolls out of view, and a field already in view does not move. Returns `null`
 * when no scroll is needed.
 */
export function keyboardRevealOffset({
  fieldTop,
  fieldHeight,
  margin,
  marginTop = 0,
  viewport,
  offset,
}: {
  fieldTop: number;
  fieldHeight: number;
  margin: number;
  marginTop?: number;
  viewport: number;
  offset: number;
}): number | null {
  if (viewport <= 0) return null;
  const wanted = Math.max(0, Math.min(fieldTop - marginTop, fieldTop + fieldHeight + margin - viewport));
  if (fieldTop - marginTop >= offset && fieldTop + fieldHeight + margin <= offset + viewport) return null;
  return Math.abs(wanted - offset) < 1 ? null : wanted;
}
