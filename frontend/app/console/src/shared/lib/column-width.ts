/*
 * B82: rough glyph widths of the console's body face (14 px cells, 12 px upper-case headers with letter spacing)
 * plus the cell's 8 px side padding, kept generous so a figure never clips. B101: upper-case headers get 9 px, so a
 * short header over short figures ("KHÁCH") is not cut either when the system face stands in for the condensed one.
 */
const CELL_CHAR_PX = 8;
const HEADER_CHAR_PX = 9;
const CELL_PADDING_PX = 20;
/** The "?" beside a header title (`HelpTip`): its 24 px button and the 2 px before it. */
const HEADER_HELP_PX = 26;

/**
 * The narrowest a fit `DataTable` column may get (`DataColumn.minWidth`): its widest cell or header, so money,
 * dates and headers are never cut off; a table wider than its card or drawer scrolls sideways. `extra` adds fixed
 * chrome around the cell text (a status pill's dot and padding); `max` caps a free-text column, which wraps past it; `help` leaves room for the "?" after the header.
 */
export function contentColumnWidth(
  header: string,
  cells: readonly string[],
  { extra = 0, max = Number.POSITIVE_INFINITY, help = false }: { extra?: number; max?: number; help?: boolean } = {},
): number {
  const longest = (texts: readonly string[]) => texts.reduce((widest, text) => Math.max(widest, [...text].length), 0);
  const width =
    Math.max(
      longest([header]) * HEADER_CHAR_PX + (help ? HEADER_HELP_PX : 0),
      cells.length ? longest(cells) * CELL_CHAR_PX + extra : 0,
    ) + CELL_PADDING_PX;
  return Math.min(width, max);
}
