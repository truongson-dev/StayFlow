import { useEffect, useRef, type ReactNode } from 'react';
import { Button, Calendar, Check, Clock, Info, ListChecks, StatusPill, Text, User } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import type { ProcessCaseItem } from '@repo/entities/process-map';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { caseCode } from '../model/process-case-code';
import { CASE_CHIP_LABEL, CASE_CHIP_TONE, type CaseChip } from '../model/process-case-rows';
import { caseStepRows, overStandard, stepsOverStandard, type CaseStepStandard } from '../model/process-case-detail';
import { durationText } from '../model/duration-text';
import { Figure, Figures } from './process-figure';
import live from './process-live.module.css';
import styles from './process-case-drawer.module.css';

/** A case token with no recorded history is known only by what the live board holds, without a start. */
export type CaseDrawerItem = Omit<ProcessCaseItem, 'startedAt'> & { startedAt: string | null };

/** One case from start to end: the figures, then each step it passed with who did it and how long it took. */
export function ProcessCaseDrawer({
  item,
  chip,
  loading = false,
  paused = false,
  runningSeconds,
  timeZone,
  stepName,
  standardOf,
  onOpenStaff,
  onClose,
}: {
  item: CaseDrawerItem;
  chip: CaseChip;
  /** The steps are still on their way. */
  loading?: boolean;
  paused?: boolean;
  /** Live clock of the step the case stands on. */
  runningSeconds?: number | null;
  timeZone?: string;
  stepName: (elementId: string) => string | undefined;
  standardOf: (elementId: string) => CaseStepStandard | undefined;
  onOpenStaff?: () => void;
  onClose: () => void;
}) {
  const { t, intl } = useConsoleText();
  const at = (instant?: string | null) => formatDateTime(instant, intl, timeZone, false);
  const running = item.status === 'RUNNING';
  const took = durationText(item.durationSeconds, t);
  const tookLabel = running ? t('Đã làm được') : t('Tổng thời gian');
  const rows = caseStepRows(item, stepName, standardOf);
  const late = overStandard(rows);
  const currentId = running ? rows.filter((row) => row.seconds == null).at(-1)?.id : undefined;
  const currentRow = useRef<HTMLLIElement>(null);
  // A long case keeps the step it stands on below the fold.
  useEffect(() => {
    currentRow.current?.scrollIntoView({ block: 'center' });
  }, [currentId]);
  const over = stepsOverStandard(rows);
  const verdict =
    over == null ? (
      <Text muted>{t('Chưa có chuẩn')}</Text>
    ) : (
      <StatusPill compact tone={over ? 'danger' : 'success'}>
        {over ? t('{0} bước vượt chuẩn', over) : t('Đúng hạn')}
      </StatusPill>
    );
  const status = (
    <StatusPill compact tone={CASE_CHIP_TONE[chip]}>
      {t(CASE_CHIP_LABEL[chip])}
    </StatusPill>
  );
  const stepPill = (row: (typeof rows)[number]) => {
    if (row.seconds == null) {
      return running ? (
        <StatusPill compact tone="info">
          {t('Đang làm')}
        </StatusPill>
      ) : (
        <StatusPill compact tone="neutral">
          {t('Chưa xong')}
        </StatusPill>
      );
    }
    if (row.tone && row.tone !== 'good') {
      return (
        <StatusPill compact tone={row.tone === 'bad' ? 'danger' : 'warning'}>
          {t('Vượt chuẩn')}
        </StatusPill>
      );
    }
    return (
      <StatusPill compact tone="success">
        {t('Đã xong')}
      </StatusPill>
    );
  };
  return (
    <DesktopOverlay
      title={t('Lượt {0}', caseCode(item.caseId))}
      eyebrow={item.processName}
      titleAside={status}
      size="wide"
      showClose
      onClose={onClose}
    >
      <div className={`${styles.body} ${live.toneScale}`}>
        <Figures>
          <Figure icon={<User size={22} color="$primary" />} label={t('Người làm chính')}>
            <strong>{item.assigneeName ?? '—'}</strong>
            {onOpenStaff && (
              <Button intent="link" onPress={onOpenStaff}>
                {t('Xem thông tin nhân viên')}
              </Button>
            )}
          </Figure>
          <Figure icon={<Calendar size={22} color="$primary" />} label={t('Bắt đầu lúc')}>
            <strong>{at(item.startedAt)}</strong>
          </Figure>
          <Figure icon={<Clock size={22} color="$primary" />} label={tookLabel}>
            <strong>{took}</strong>
          </Figure>
          <Figure icon={<ListChecks size={22} color="$primary" />} label={t('So với chuẩn')}>
            {verdict}
          </Figure>
        </Figures>
        <div className={styles.columns}>
          <div className={styles.side}>
            <section className={styles.card}>
              <h3>
                <Info size={16} color="$primary" /> {t('Thông tin lượt')}
              </h3>
              <dl className={styles.facts}>
                <Fact label={t('Quy trình')}>{item.processName}</Fact>
                <Fact label={t('Mã lượt')}>
                  <code className={styles.code}>{caseCode(item.caseId)}</code>
                </Fact>
                <Fact label={t('Trạng thái')}>{status}</Fact>
                <Fact label={t('Người làm chính')}>{item.assigneeName ?? '—'}</Fact>
                <Fact label={t('Bắt đầu lúc')}>{at(item.startedAt)}</Fact>
                <Fact label={t('Xong lúc')}>{at(item.endedAt)}</Fact>
                <Fact label={tookLabel}>{took}</Fact>
                <Fact label={t('So với chuẩn')}>{verdict}</Fact>
              </dl>
            </section>
            <section className={styles.card}>
              <h3>
                <Info size={16} color="$primary" /> {t('Ghi chú & bất thường')}
              </h3>
              {paused && <p>{t('Lượt đang tạm dừng.')}</p>}
              {item.abortReason && <p>{t('Lý do hủy: {0}', item.abortReason)}</p>}
              {late.map((row) => (
                <p key={row.id}>{t('{0} vượt chuẩn {1}%', row.label, row.deviation ?? 0)}</p>
              ))}
              {!paused && !item.abortReason && !late.length && (
                <p className={styles.quiet}>
                  <Info size={14} color="$muted" /> {t('Không có ghi chú hoặc bất thường được ghi nhận.')}
                </p>
              )}
            </section>
          </div>
          <section className={styles.timelineCard}>
            <h3>
              <ListChecks size={16} color="$primary" /> {t('Dòng thời gian xử lý')}
            </h3>
            {!rows.length && <p>{loading ? t('Đang tải…') : t('Chưa có bước nào được ghi lại.')}</p>}
            <ol className={styles.timeline}>
              {rows.map((row) => (
                <li key={row.id} ref={row.id === currentId ? currentRow : undefined} className={styles.entry}>
                  <span className={styles.rail} aria-hidden>
                    <i className={styles.line} />
                    <i
                      className={styles.mark}
                      data-state={
                        row.id === currentId ? 'current' : row.seconds == null ? 'open' : (row.tone ?? 'good')
                      }
                    >
                      {row.seconds != null && <Check size={12} color="white" />}
                    </i>
                    <i className={styles.line} />
                  </span>
                  <div className={styles.step} data-current={row.id === currentId || undefined}>
                    <div className={styles.stepName}>
                      <strong title={row.label}>{row.label}</strong>
                      <small>
                        <User size={12} color="$muted" /> {row.person ?? '—'}
                      </small>
                    </div>
                    <Stamp label={t('Bắt đầu')}>{at(row.startedAt)}</Stamp>
                    <Stamp label={t('Xong lúc')}>{row.completedAt ? at(row.completedAt) : '—'}</Stamp>
                    <Stamp label={t('Thời gian')}>
                      {durationText(row.id === currentId ? runningSeconds : row.seconds, t)}
                    </Stamp>
                    {stepPill(row)}
                  </div>
                </li>
              ))}
            </ol>
            {item.stepCount > item.steps.length && (
              <p>{t('Chỉ hiện {0} bước gần nhất trong {1} bước.', item.steps.length, item.stepCount)}</p>
            )}
          </section>
        </div>
      </div>
    </DesktopOverlay>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Stamp({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className={styles.stamp}>
      <small>{label}</small>
      {children}
    </span>
  );
}
