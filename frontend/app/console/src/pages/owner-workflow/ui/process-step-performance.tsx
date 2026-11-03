import { useState } from 'react';
import { Input, ListChecks, NavigationTabs, Search, TriangleAlert } from '@di/ui';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import type { RankedStep } from '../model/process-stage-health';
import { defaultStepTab, needsAttention, searchSteps, type StepTab } from '../model/process-step-groups';
import { AllPanel, AttentionPanel } from './process-step-panels';
import styles from './process-step-performance.module.css';

/** How every step of a process performs: the steps to look at or all of them. */
export function ProcessStepPerformance({
  rows,
  formatDuration,
  onSelect,
}: {
  /** The process's steps, the slowest first. */
  rows: RankedStep[];
  formatDuration: (seconds: number | null | undefined) => string;
  onSelect: (stepId: string) => void;
}) {
  const { t } = useConsoleText();
  const [tab, setTab] = useState<StepTab>(() => defaultStepTab(rows));
  const [query, setQuery] = useState('');
  const attention = rows.filter(needsAttention).length;
  const shown = searchSteps(rows, query);
  const list = { rows: shown, formatDuration, onSelect };
  return (
    <div className={styles.body}>
      <div className={styles.head}>
        <NavigationTabs
          compact
          label={t('Chọn nhóm bước để xem')}
          value={tab}
          options={[
            { value: 'attention', label: `${t('Cần chú ý')} (${attention})`, icon: TriangleAlert },
            { value: 'all', label: `${t('Tất cả bước')} (${rows.length})`, icon: ListChecks },
          ]}
          onValueChange={setTab}
        />
        <div className={styles.searchRow}>
          <label className={surface.search}>
            <Search size={16} color="$muted" />
            <Input
              appearance="embedded"
              // Inside a drawer the field takes the overlay input look; the label already carries the focus ring.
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
        {tab === 'attention' ? <AttentionPanel {...list} searching={query.trim() !== ''} /> : <AllPanel {...list} />}
      </div>
    </div>
  );
}
