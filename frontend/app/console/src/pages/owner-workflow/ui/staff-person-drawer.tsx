import { Clock, Layers, ListChecks, NavigationTabs, StatusPill, Users, CheckCircle } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import { RecordSection } from '@di/ui/record-detail.web';
import { useState, type ReactNode } from 'react';
import { useConsoleText } from '@/shared/i18n';
import type { StaffPerformanceItem, StaffPerformanceWork } from '@repo/entities/process-map';
import { hasLiveReading, peakPoint, roleOf } from '../model/staff-performance-view';
import { durationText } from '../model/duration-text';
import { percentText } from '../model/percent-text';
import { Figure, Figures } from './process-figure';
import { StaffLoadChart } from './staff-load-chart';
import styles from './staff-performance.module.css';

type DrawerTab = 'overview' | 'current' | 'done';

/** Open work shown on the overview before "see all" switches to the work tab. */
const PREVIEW_WORK = 3;

/** The person picked in the roster, in three tabs: how they stand, what they hold now and what they finished. */
export function StaffPersonDrawer({
  person,
  windowLabel,
  formatPoint,
  formatClock,
  renderOpen,
  renderDone,
  onClose,
}: {
  person: StaffPerformanceItem;
  windowLabel: string;
  formatPoint: (instant: string) => string;
  formatClock: (instant: string) => string;
  renderOpen: (item: StaffPerformanceWork) => ReactNode;
  renderDone: (item: StaffPerformanceWork) => ReactNode;
  onClose: () => void;
}) {
  const { t } = useConsoleText();
  const live = hasLiveReading(person);
  const peak = peakPoint(person);
  const [tab, setTab] = useState<DrawerTab>('overview');
  return (
    <DesktopOverlay
      size="detail"
      showClose
      eyebrow={roleOf(person, t)}
      title={person.name}
      subtitle={person.shiftStartedAt ? t('vào ca lúc {0}', formatClock(person.shiftStartedAt)) : undefined}
      titleAside={
        <StatusPill compact tone={live ? 'info' : 'neutral'}>
          {live ? (person.openCount ? t('Đang làm {0} việc', person.openCount) : t('Đang trong ca')) : t('Ngoài ca')}
        </StatusPill>
      }
      onClose={onClose}
    >
      <div className={styles.drawerTabs}>
        <NavigationTabs
          compact
          label={t('Chọn thông tin nhân viên cần xem')}
          value={tab}
          options={[
            { value: 'overview', label: t('Tổng quan'), icon: Users },
            { value: 'current', label: `${t('Việc hiện tại')} (${person.openWork.length})`, icon: ListChecks },
            { value: 'done', label: `${t('Đã hoàn tất')} (${person.completedCount})`, icon: CheckCircle },
          ]}
          onValueChange={setTab}
        />
      </div>
      {tab === 'overview' && (
        <>
          <Figures>
            <Figure icon={<Users size={20} color="$primary" />} label={t('Công suất hiện tại')}>
              <strong>{live ? `${person.currentLoadPercent}%` : '—'}</strong>
            </Figure>
            <Figure icon={<Layers size={20} color="$primary" />} label={t('Công suất trung bình')}>
              <strong>{percentText(person.averageLoadPercent)}</strong>
            </Figure>
            <Figure icon={<Clock size={20} color="$primary" />} label={t('Công suất cao nhất')}>
              <strong>{percentText(person.peakLoadPercent)}</strong>
              {peak && <small className={styles.muted}>{t('lúc {0}', formatPoint(peak.at))}</small>}
            </Figure>
            <Figure icon={<CheckCircle size={20} color="$primary" />} label={t('Việc đã xong')}>
              <strong>{person.completedCount}</strong>
              {person.completedCount > 0 && (
                <small className={styles.muted}>
                  {t('Trung bình {0} mỗi việc', durationText(person.meanSeconds, t))}
                </small>
              )}
            </Figure>
          </Figures>
          <RecordSection title={t('Công suất {0}', windowLabel)}>
            <StaffLoadChart
              person={person}
              label={t('Công suất của {0}', person.name)}
              formatTick={formatPoint}
              formatPoint={formatPoint}
            />
          </RecordSection>
          {person.openWork.length > 0 && (
            <RecordSection title={t('Việc hiện tại')} count={person.openWork.length}>
              <ul className={styles.work}>{person.openWork.slice(0, PREVIEW_WORK).map(renderOpen)}</ul>
              {person.openWork.length > PREVIEW_WORK && (
                <button type="button" className={styles.full} onClick={() => setTab('current')}>
                  {t('Xem tất cả')} →
                </button>
              )}
            </RecordSection>
          )}
        </>
      )}
      {tab === 'current' &&
        (person.openWork.length ? (
          <ul className={styles.work}>{person.openWork.map(renderOpen)}</ul>
        ) : (
          <p className={styles.muted}>{t('Hiện không làm việc nào.')}</p>
        ))}
      {tab === 'done' &&
        (person.recentWork.length ? (
          <div>
            <div className={styles.doneHead}>
              <span>{t('Việc')}</span>
              <span>{t('Mã lượt')}</span>
              <span>{t('Bắt đầu')}</span>
              <span>{t('Xong lúc')}</span>
              <span>{t('Đã mất')}</span>
            </div>
            {person.recentWork.map(renderDone)}
            {person.completedCount > person.recentWork.length && (
              <p className={styles.muted}>{t('Hiển thị {0} việc gần nhất.', person.recentWork.length)}</p>
            )}
          </div>
        ) : (
          <p className={styles.muted}>{t('Chưa xong việc nào {0}.', windowLabel)}</p>
        ))}
    </DesktopOverlay>
  );
}
