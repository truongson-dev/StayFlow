import styles from './heatmap.module.css';

export interface HeatmapRow {
  key: string;
  label: string;
  /** One value per column, 0 to 100; null where the day could not be measured. */
  cells: readonly (number | null)[];
}

/** Shade 1 to 6 of a 0 to 100 value: one step per fifteen points, the last from 75 up. */
export function heatLevel(value: number): number {
  return Math.min(6, Math.max(1, Math.floor(Math.max(0, value) / 15) + 1));
}

/**
 * Grid of rows by columns shaded in one hue, darker meaning more, with the value written in every cell so colour is
 * never the only carrier. A real table, so assistive technology reads it row by row. Callers own units and labels.
 */
export function Heatmap({
  label,
  columns,
  rows,
  formatValue,
  unknownLabel,
  lowLabel,
  highLabel,
  emptyMessage,
}: {
  label: string;
  columns: readonly string[];
  rows: readonly HeatmapRow[];
  formatValue: (value: number) => string;
  /** Read for a cell with no value, such as "No data". */
  unknownLabel: string;
  /** Names of the two ends of the colour scale under the grid. */
  lowLabel: string;
  highLabel: string;
  emptyMessage: string;
}) {
  if (!rows.some((row) => row.cells.some((cell) => cell !== null)))
    return <p className={styles.empty}>{emptyMessage}</p>;
  return (
    <figure className={styles.figure}>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label={label}>
        <table className={styles.table}>
          <caption className={styles.caption}>{label}</caption>
          <thead>
            <tr>
              <td className={styles.corner} />
              {columns.map((column) => (
                <th key={column} scope="col" className={styles.column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className={styles.row}>
                  {row.label}
                </th>
                {columns.map((column, index) => {
                  const value = row.cells[index] ?? null;
                  const text = value === null ? unknownLabel : formatValue(value);
                  return (
                    <td
                      key={column}
                      className={styles.cell}
                      data-level={value === null ? 'none' : heatLevel(value)}
                      title={`${row.label}, ${column}: ${text}`}
                    >
                      {value === null ? '—' : text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className={styles.scale} aria-hidden="true">
        <span>{lowLabel}</span>
        {[1, 2, 3, 4, 5, 6].map((level) => (
          <span key={level} className={styles.step} data-level={level} />
        ))}
        <span>{highLabel}</span>
      </figcaption>
    </figure>
  );
}
