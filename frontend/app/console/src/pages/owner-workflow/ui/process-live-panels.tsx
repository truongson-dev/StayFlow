import { useState, type ReactNode } from 'react';
import { Clipboard, ListChecks, NavigationTabs, TriangleAlert } from '@di/ui';
import { DesktopOverlay, SelectField } from '@di/ui/desktop.web';
import { isCustomPeriod, type ProcessPeriod } from '@repo/entities/process-map';
import { useConsoleText } from '@/shared/i18n';
import { toneWord } from '../model/process-stage-health';
import { ProcessDateRange } from './process-date-range';
import stepStyles from './process-step-performance.module.css';
import styles from './process-live.module.css';

export type StageMetricMode = 'count' | 'time';
const modes: { value: StageMetricMode; label: string }[] = [
  { value: 'count', label: 'Số lượt' },
  { value: 'time', label: 'Thời gian' },
];
const legendTones = ['good', 'watch', 'warn', 'bad'] as const;

/** Page strip: the view tabs on the left, the process choice and the one period every figure below follows on the right, and a notice only while the live connection is lost. */
export function ProcessLiveHeader({
  connected,
  connecting = false,
  period,
  today,
  onPeriodChange,
  tabs,
  picker,
  actions,
}: {
  /** The live stream of the viewed process is connected right now. */
  connected: boolean;
  /** The stream is still being opened for the first time: not yet live, but not lost either. */
  connecting?: boolean;
  period: ProcessPeriod;
  /** Today in the hotel; no later day can be chosen. */
  today: string;
  onPeriodChange: (period: ProcessPeriod) => void;
  tabs?: ReactNode;
  picker?: ReactNode;
  actions?: ReactNode;
}) {
  const { t } = useConsoleText();
  return (
    <header className={styles.header}>
      {tabs}
      {!connected && !connecting && (
        <div className={styles.headline}>
          <span className={styles.liveBadge} role="status">
            <i />
            {t('Mất kết nối trực tiếp')}
          </span>
        </div>
      )}
      <div className={styles.headerControls}>
        {picker}
        <div className={styles.period} role="group" aria-label={t('Chọn khoảng thời gian')}>
          {([1, 7, 30] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={!isCustomPeriod(period) && period.days === value}
              onClick={() => onPeriodChange({ days: value })}
            >
              {value === 1 ? t('Hôm nay') : t('{0} ngày qua', value)}
            </button>
          ))}
        </div>
        <ProcessDateRange period={period} today={today} onPeriodChange={onPeriodChange} />
        {actions}
      </div>
    </header>
  );
}

/** The process line: a titled card with the reading mode, and beside the title the steps over their standard. */
export function ProcessStagePanel({
  title,
  mode,
  onModeChange,
  slowSteps = 0,
  onViewSlowSteps,
  fullMap,
  onFullMapChange,
  children,
}: {
  title: string;
  mode: StageMetricMode;
  onModeChange: (mode: StageMetricMode) => void;
  /** Steps slower than their standard (slow and very slow); the pill shows only while there are some. */
  slowSteps?: number;
  /** Opens the steps ranked slowest first. */
  onViewSlowSteps?: () => void;
  /** Whether the whole drawing replaces the stage line; absent while the process has no drawing to show. */
  fullMap?: boolean;
  onFullMapChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useConsoleText();
  return (
    <section className={styles.panel} aria-label={t('Quy trình {0}', title)}>
      <div className={styles.panelHeader}>
        <div className={styles.panelTitle}>
          <h2>{title}</h2>
          {slowSteps > 0 && onViewSlowSteps && (
            <button
              type="button"
              className={styles.slowPill}
              aria-label={t('{0}. Bấm để xem các bước chậm', t('{0} bước vượt chuẩn', slowSteps))}
              onClick={onViewSlowSteps}
            >
              <TriangleAlert size={14} />
              {t('{0} bước vượt chuẩn', slowSteps)}
            </button>
          )}
        </div>
        <div className={styles.panelControls}>
          <div className={styles.period} role="group" aria-label={t('Số liệu dưới mỗi giai đoạn')}>
            {modes.map((item) => (
              <button
                type="button"
                key={item.value}
                aria-pressed={mode === item.value}
                onClick={() => onModeChange(item.value)}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
          {fullMap !== undefined && onFullMapChange && (
            <div className={styles.period} role="group" aria-label={t('Cách xem quy trình')}>
              <button type="button" aria-pressed={fullMap} onClick={() => onFullMapChange(!fullMap)}>
                {t('Xem toàn bộ')}
              </button>
            </div>
          )}
        </div>
      </div>
      <ul
        className={styles.toneLegend}
        aria-label={t('Chú thích màu')}
        title={t('So với thời gian chuẩn của bước chậm nhất trong giai đoạn')}
      >
        {legendTones.map((tone) => (
          <li key={tone}>
            <i data-tone={tone} />
            {toneWord(tone, t)}
          </li>
        ))}
        <li>
          <i data-tone="none" />
          {t('Chưa có thời gian chuẩn')}
        </li>
      </ul>
      {children}
    </section>
  );
}

const legend = [
  { tone: 'active', label: 'Đang có lượt xử lý' },
  { tone: 'passed', label: 'Đã đi qua' },
  { tone: 'complete', label: 'Nhánh đã đủ điều kiện' },
  { tone: 'missing', label: 'Nhánh còn thiếu điều kiện' },
];

type StageDetailTab = 'detail' | 'steps';

/** Detail of one stage in two tabs: the branch graph with its legend, and the list of the stage's own steps. */
export function ProcessStepDetail({
  title,
  count,
  stepCount,
  steps,
  onClose,
  children,
}: {
  title: string;
  count: string;
  /** How many steps the stage has. */
  stepCount: number;
  /** The stage's steps as a list. */
  steps: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useConsoleText();
  const [tab, setTab] = useState<StageDetailTab>('detail');
  return (
    <DesktopOverlay
      size="detail"
      title={t('Giai đoạn: {0}', title)}
      subtitle={count}
      bleed
      contentGap={0}
      showClose
      onClose={onClose}
    >
      <div className={stepStyles.body}>
        <div className={stepStyles.head}>
          <NavigationTabs
            compact
            label={t('Chọn nội dung cần xem')}
            value={tab}
            options={[
              { value: 'detail', label: t('Chi tiết'), icon: Clipboard },
              { value: 'steps', label: `${t('Các bước')} (${stepCount})`, icon: ListChecks },
            ]}
            onValueChange={setTab}
          />
        </div>
        {tab === 'detail' ? (
          <div className={styles.detailPane}>
            {children}
            <ul className={styles.legend} aria-label={t('Chú thích')}>
              {legend.map((item) => (
                <li key={item.tone}>
                  <i data-tone={item.tone} />
                  {t(item.label)}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          steps
        )}
      </div>
    </DesktopOverlay>
  );
}

/** One dropdown to choose the process; a process with late cases says how many in its option. */
export function ProcessPicker({
  items,
  value,
  onChange,
}: {
  items: { id: string; label: string; late: number }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useConsoleText();
  return (
    <div className={styles.picker}>
      <SelectField
        appearance="popover"
        accessibilityLabel={t('Chọn quy trình')}
        value={value}
        onValueChange={onChange}
        options={items.map((item) => ({
          value: item.id,
          label: item.late > 0 ? `${item.label} · ${t('{0} lượt bị trễ', item.late)}` : item.label,
        }))}
      />
    </div>
  );
}
