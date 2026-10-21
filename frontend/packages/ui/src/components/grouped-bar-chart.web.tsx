import { trendScale } from '../lib/chart-scene';
import styles from './grouped-bar-chart.module.css';

export interface GroupedBarSeries {
  key: string;
  label: string;
}

export interface GroupedBarGroup {
  key: string;
  /** Short label under the group, such as a week number. */
  label: string;
  /** Full description of the group, read by assistive technology and shown as its hover text. */
  detail: string;
  /** Value per series key; a missing key counts as zero. */
  values: Readonly<Record<string, number>>;
}

const amount = (group: GroupedBarGroup, key: string) => Math.max(0, group.values[key] ?? 0);

/**
 * Side-by-side bars of up to two series per group on one zero-based axis, drawn with flex boxes. Many groups scroll
 * inside the chart's own focusable region instead of squeezing; a visually hidden table gives the same figures to
 * assistive technology. Callers own units, labels and aggregation; nothing is filled in.
 */
export function GroupedBarChart({
  label,
  series,
  groups,
  formatValue,
  formatAxis = formatValue,
  emptyMessage,
}: {
  label: string;
  /** The first series is drawn in the brand colour, the second in a lighter tint of it. */
  series: readonly [GroupedBarSeries, GroupedBarSeries?];
  groups: readonly GroupedBarGroup[];
  formatValue: (value: number) => string;
  formatAxis?: (value: number) => string;
  emptyMessage: string;
}) {
  const values = groups.flatMap((group) => series.flatMap((item) => (item ? [amount(group, item.key)] : [])));
  if (!values.some((value) => value > 0)) return <p className={styles.empty}>{emptyMessage}</p>;
  const { max, ticks } = trendScale(values);
  const shown = series.filter((item): item is GroupedBarSeries => Boolean(item));
  return (
    <figure className={styles.figure}>
      <div className={styles.frame}>
        <div className={styles.axis} aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className={styles.tick}>
              {formatAxis(tick)}
            </span>
          ))}
        </div>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label={label}>
          <div className={styles.plot} aria-hidden="true" style={{ ['--ticks' as string]: ticks.length - 1 }}>
            {groups.map((group) => (
              <div key={group.key} className={styles.group} title={group.detail}>
                {shown.map((item, index) => (
                  <span
                    key={item.key}
                    className={styles.bar}
                    data-series={index}
                    style={{ height: `${(amount(group, item.key) / max) * 100}%` }}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className={styles.labels} aria-hidden="true">
            {groups.map((group) => (
              <span key={group.key} className={styles.label}>
                {group.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className={styles.tableView}>
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col" />
              {shown.map((item) => (
                <th key={item.key} scope="col">
                  {item.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.key}>
                <th scope="row">{group.detail}</th>
                {shown.map((item) => (
                  <td key={item.key}>{formatValue(amount(group, item.key))}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className={styles.legend}>
        {shown.map((item, index) => (
          <span key={item.key} className={styles.legendItem}>
            <span className={styles.swatch} data-series={index} aria-hidden="true" />
            {item.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
