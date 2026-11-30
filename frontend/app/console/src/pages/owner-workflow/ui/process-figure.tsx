import type { ReactNode } from 'react';
import styles from './process-figure.module.css';

/** A row of headline figures; `onPage` lifts them off a grey page instead of a white drawer. */
export const Figures = ({ onPage, children }: { onPage?: boolean; children: ReactNode }) => (
  <div className={styles.figures} data-on-page={onPage || undefined}>
    {children}
  </div>
);

/** One headline figure: an icon, what it measures and its value, coloured only when the value is a verdict. */
export function Figure({
  icon,
  label,
  tone,
  children,
}: {
  icon: ReactNode;
  label: string;
  tone?: 'good' | 'watch' | 'bad';
  children: ReactNode;
}) {
  return (
    <div className={styles.figure} data-tone={tone}>
      <span className={styles.icon}>{icon}</span>
      <div>
        <span>{label}</span>
        {children}
      </div>
    </div>
  );
}
