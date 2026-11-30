import type { ComponentProps, ReactNode } from 'react';
import { ControlDensityProvider, SearchFilters as SharedSearchFilters } from '@di/ui/desktop.web';
import styles from './console-filters.module.css';

/** Full-width fields for Console filter dialogs; criteria and callbacks stay with the caller. */
export function ConsoleFilterFields({ children }: { children: ReactNode }) {
  return (
    <ControlDensityProvider density="compact">
      <div className={styles.fields}>{children}</div>
    </ControlDensityProvider>
  );
}

export function ConsoleSearchFilters({ children, ...props }: ComponentProps<typeof SharedSearchFilters>) {
  return (
    <SharedSearchFilters {...props}>
      <ConsoleFilterFields>{children}</ConsoleFilterFields>
    </SharedSearchFilters>
  );
}
