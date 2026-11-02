import { Check, Info, TriangleAlert } from '@di/ui';
import type { ReactNode } from 'react';
import styles from './verdict-strip.module.css';

export type VerdictTone = 'good' | 'watch' | 'bad' | 'none';

const ICON = { good: Check, watch: TriangleAlert, bad: TriangleAlert, none: Info } as const;

/** The one sentence a tab opens with: what the manager should conclude, with a few supporting facts beside it. */
export function VerdictStrip({ tone, headline, facts }: { tone: VerdictTone; headline: string; facts?: ReactNode[] }) {
  const Icon = ICON[tone];
  return (
    <div className={styles.strip} data-tone={tone} role="status">
      <span className={styles.icon}>
        <Icon size={20} />
      </span>
      <strong className={styles.headline}>{headline}</strong>
      {facts && facts.length > 0 && (
        <ul className={styles.facts}>
          {facts.map((fact, index) => (
            <li key={index}>{fact}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
