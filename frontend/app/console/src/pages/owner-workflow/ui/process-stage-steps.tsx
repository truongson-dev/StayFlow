import { useState } from 'react';
import { Input, Search } from '@di/ui';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import type { RankedStep } from '../model/process-stage-health';
import { searchSteps } from '../model/process-step-groups';
import { AllPanel } from './process-step-panels';
import styles from './process-step-performance.module.css';

/** The steps of one stage, the slowest first, each opening its own detail. */
export function ProcessStageSteps({
  rows,
  formatDuration,
  onSelect,
}: {
  rows: RankedStep[];
  formatDuration: (seconds: number | null | undefined) => string;
  onSelect: (stepId: string) => void;
}) {
  const { t } = useConsoleText();
  const [query, setQuery] = useState('');
  return (
    <div className={styles.body}>
      <div className={styles.head}>
        <div className={styles.searchRow}>
          <label className={surface.search}>
            <Search size={16} color="$muted" />
            <Input
              appearance="embedded"
              height={40}
              minHeight={40}
              borderRadius={0}
              backgroundColor="transparent"
              focusStyle={{ borderWidth: 0, outlineWidth: 0, boxShadow: 'none' }}
              aria-label={t('Tìm tên bước…')}
              placeholder={t('Tìm tên bước…')}
              value={query}
              onChangeText={setQuery}
            />
          </label>
        </div>
      </div>
      <div className={styles.content}>
        <AllPanel rows={searchSteps(rows, query)} formatDuration={formatDuration} onSelect={onSelect} />
      </div>
    </div>
  );
}
