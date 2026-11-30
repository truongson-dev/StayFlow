import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  Bed,
  Calendar,
  CalendarClock,
  Clock,
  Compass,
  Globe,
  Info,
  LoadFailedState,
  ToastNotice,
  Text,
  TriangleAlert,
  UserRound,
  Users,
  Wallet,
  ArrowDown,
  ArrowUp,
} from '@di/ui';
import { NoticeCard, surfaceStyles as surface } from '@di/ui/desktop.web';
import { isAnalyticsRangeError, type AnalyticsNotice } from '@repo/entities/report';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { noticeLine, type AnalyticsFormat, type NoticeIcon } from '../model/analytics-copy';
import styles from './hotel-analytics.module.css';

const noticeIcons: Readonly<Record<NoticeIcon, typeof Bed>> = {
  clock: Clock,
  guest: UserRound,
  guests: Users,
  globe: Globe,
  channel: Compass,
  up: ArrowUp,
  down: ArrowDown,
  wallet: Wallet,
  due: CalendarClock,
  calendar: Calendar,
  lead: CalendarClock,
  alert: TriangleAlert,
  room: Bed,
};

/** The page's three "worth noticing" cards, worded from the backend's notices; none when there is nothing to say. */
export function NoticeRow({
  notices,
  format,
  previous,
}: {
  notices: readonly AnalyticsNotice[];
  format: AnalyticsFormat;
  /** What the figures were compared with, as words. */
  previous: string;
}) {
  const lines = notices.flatMap((notice) => noticeLine(notice, format, previous) ?? []);
  if (!lines.length) return null;
  return (
    <div className={styles.notices}>
      {lines.map((line) => {
        const Icon = noticeIcons[line.icon];
        return (
          <NoticeCard key={line.code} title={format.t('Điều đáng chú ý')} tone={line.tone} icon={<Icon size={22} />}>
            {line.text}
          </NoticeCard>
        );
      })}
    </div>
  );
}

/** Said above the figures of a range that holds too few records to compare: the figures stay, only the verdicts wait. */
export function ThinDataNotice({ children }: { children: ReactNode }) {
  const { t } = useConsoleText();
  return (
    <div className={styles.notices}>
      <NoticeCard title={t('Chưa đủ dữ liệu')} icon={<Info size={22} />}>
        {children}
      </NoticeCard>
    </div>
  );
}

/**
 * Loading, failure and the chosen content of one analytics tab. A failure always has a way out: the toast offers a
 * retry and, with nothing to show yet, so does the state in the page. A range the backend refuses is the exception: a
 * retry would be refused again, so the reason is said in the page and the way out is to pick another range. A range
 * with too few records still shows its figures, under a notice that no verdicts are drawn from them.
 */
export function AnalyticsBoundary<Data extends { enough: boolean }>({
  query,
  failed,
  caption,
  notEnough,
  children,
}: {
  query: UseQueryResult<Data>;
  /** Plain words for what could not be loaded. */
  failed: string;
  /** What the figures are set against, said above them once they have loaded. */
  caption?: (data: Data) => string;
  notEnough: (data: Data) => ReactNode;
  children: (data: Data) => ReactNode;
}) {
  const { t, message } = useConsoleText();
  const { data } = query;
  return (
    <>
      {query.isPending && (
        <div className={surface.state}>
          <Text muted>{t('Đang tải phân tích…')}</Text>
        </div>
      )}
      {query.isError && isAnalyticsRangeError(query.error) && (
        <div className={surface.state} role="alert">
          <Text color="$danger">{message(requestError(query.error))}</Text>
        </div>
      )}
      {query.isError && !isAnalyticsRangeError(query.error) && (
        <>
          <ToastNotice action={{ label: t('Thử lại'), onPress: () => void query.refetch() }} eventKey={query.error}>
            {message(requestError(query.error))}
          </ToastNotice>
          {!data && <LoadFailedState message={failed} onRetry={() => void query.refetch()} />}
        </>
      )}
      {data && (
        <>
          {caption && (
            <Text muted fontSize={13}>
              {caption(data)}
            </Text>
          )}
          {!data.enough && <ThinDataNotice>{notEnough(data)}</ThinDataNotice>}
          {children(data)}
        </>
      )}
    </>
  );
}
