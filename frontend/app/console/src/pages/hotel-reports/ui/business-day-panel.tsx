import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Bed,
  CalendarClock,
  Check,
  ClipboardPen,
  Clock,
  Info,
  ListChecks,
  LockKeyhole,
  RefreshCw,
  Wallet as WalletIcon,
  Button,
  Input,
  LoadFailedState,
  StatusPill,
  Text,
  ToastNotice,
  YStack,
} from '@di/ui';
import { DesktopOverlay, HelpTip, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { addDays, formatBusinessDate, formatZonedDate, zonedTime } from '@repo/shared/lib';
import { businessDayChecklistQueryOptions, type BusinessDayIssue } from '@repo/entities/business-day';
import { closeBusinessDayMutationOptions } from '@repo/features/close-business-day';
import { useConsoleText } from '@/shared/i18n';
import { numberHelp, requestError, type NumberHelpKey } from '@/shared/lib';
import { ProgressSteps } from '@di/ui/progress-steps.web';
import styles from './hotel-reports.module.css';

const issueIcons = { departures: CalendarClock, arrivals: ClipboardPen, cashShift: WalletIcon, roomOccupancy: Bed };
const issueHelp: Record<BusinessDayIssue['kind'], NumberHelpKey> = {
  departures: 'closeDepartures',
  arrivals: 'closeArrivals',
  cashShift: 'closeCashShift',
  roomOccupancy: 'closeRoomOccupancy',
};
const issueLabels: Record<BusinessDayIssue['kind'], string> = {
  departures: 'Khách đến hạn trả phòng',
  arrivals: 'Đặt phòng quá hạn chưa xử lý',
  cashShift: 'Ca thu ngân',
  roomOccupancy: 'Trạng thái phòng và khách đang ở',
};

export interface BusinessDayIssueAction {
  label: string;
  onPress: () => void;
}

/**
 * Business-day close remains separate from attendance and cash-shift close. App owns issue navigation. The backend
 * decides when a day can be closed (`latestClosableDate`) and says from which instant (`closableFrom`); this panel
 * only shows that time and the hotel's own date today in the hotel time zone.
 */
export function BusinessDayPanel({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  today,
  canClose,
  canReadPolicy,
  issueAction,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  /** The hotel's calendar date today (`YYYY-MM-DD`), which may be later than the open business day. */
  today: string;
  canClose: boolean;
  /** Only a viewer who can read business policies is told where the closing time is set. */
  canReadPolicy: boolean;
  issueAction?: (issue: BusinessDayIssue) => BusinessDayIssueAction | undefined;
}) {
  const { t, message, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const checklist = useQuery(businessDayChecklistQueryOptions(client, sessionScope, accommodationId));
  const closing = useMutation(closeBusinessDayMutationOptions({ client, queryClient, sessionScope, accommodationId }));
  const [date, setDate] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [discard, setDiscard] = useState(false);
  const lock = useRef(false);
  const data = checklist.data;
  const label = (day: string) => formatBusinessDate(day, intl);
  const reset = () => {
    setDate(null);
    setNote('');
    setDiscard(false);
  };
  const requestClose = () => {
    if (lock.current) return;
    if (note.trim()) setDiscard(true);
    else reset();
  };
  const submit = async () => {
    if (!date || !canClose || !checklist.data?.native || lock.current) return;
    lock.current = true;
    try {
      await closing.mutateAsync({ date, note });
      reset();
    } catch {
      /* Keep the confirmed date and note: the same submission can safely verify a lost response. */
    } finally {
      lock.current = false;
    }
  };
  return (
    <section className={styles.closing} aria-label={t('Chốt ngày kinh doanh')}>
      <YStack gap={16} minWidth={0}>
        <div className={styles.closingIntro}>
          <h2>{data ? t('Chốt ngày {0}', label(data.businessDate)) : t('Chốt ngày kinh doanh')}</h2>
          <Text muted>
            {data && data.businessDate < today
              ? t('Hôm nay là {0}; ngày kinh doanh {1} vẫn đang mở.', label(today), label(data.businessDate))
              : t('Chốt số liệu ngày đang mở và chuyển giao dịch mới sang ngày tiếp theo.')}
          </Text>
          <div className={styles.inlineNote}>
            <Info size={16} color="$primary" />
            <Text muted>{t('Khách đang ở và công nợ vẫn được theo dõi. Chốt ngày không kết thúc ca làm việc.')}</Text>
          </div>
        </div>
        {checklist.isPending && <Text muted>{t('Đang kiểm tra…')}</Text>}
        {checklist.isError && (
          <ToastNotice
            eventKey={checklist.error}
            action={{ label: t('Thử lại'), onPress: () => void checklist.refetch() }}
          >
            {message(requestError(checklist.error))}
          </ToastNotice>
        )}
        {checklist.isError && !data && (
          <LoadFailedState message={t('Chưa tải được checklist chốt ngày.')} onRetry={() => void checklist.refetch()} />
        )}
        {data && (
          <>
            <ProgressSteps
              label={t('Các bước chốt ngày')}
              steps={[
                {
                  label: t('Kiểm tra'),
                  icon: ListChecks,
                  tone: checklist.isFetching || checklist.isError ? 'current' : 'done',
                  animate: false,
                },
                {
                  label: t('Xử lý việc còn tồn'),
                  icon: ClipboardPen,
                  tone: data.issues.length ? 'current' : 'done',
                  animate: false,
                },
                {
                  label: t('Xác nhận chốt'),
                  icon: LockKeyhole,
                  tone:
                    !data.issues.length &&
                    data.native &&
                    data.businessDate <= data.latestClosableDate &&
                    !checklist.isError &&
                    !checklist.isFetching
                      ? 'current'
                      : 'upcoming',
                  animate: false,
                },
              ]}
            />
            <div className={styles.closingGrid}>
              <section className={surface.card} aria-label={t('Việc cần xử lý')}>
                <h3 className={styles.sectionHeading}>{t('Việc cần xử lý')}</h3>
                <Text muted>{t('Hoàn tất các mục còn tồn trước khi xác nhận chốt ngày.')}</Text>
                <div className={styles.checklist}>
                  {(Object.keys(issueLabels) as BusinessDayIssue['kind'][]).map((kind) => {
                    const issues = data.issues.filter((issue) => issue.kind === kind);
                    const Icon = issueIcons[kind];
                    return (
                      <div
                        key={kind}
                        className={styles.checkGroup}
                        data-clear={!issues.length && !checklist.isError && data.native ? '' : undefined}
                      >
                        <div className={styles.checkHeading}>
                          <span className={styles.checkIcon}>
                            {!issues.length && !checklist.isError && data.native ? (
                              <Check size={20} color="$desktopSuccessText" />
                            ) : (
                              <Icon size={20} color="$actionWarningTextThemed" />
                            )}
                          </span>
                          <strong>
                            {t(issueLabels[kind])}
                            <HelpTip subject={t(issueLabels[kind])} help={numberHelp(issueHelp[kind], t)} />
                          </strong>
                          <StatusPill tone={issues.length ? 'warning' : 'neutral'}>
                            {issues.length ? t('{0} mục', issues.length) : t('Không có mục tồn')}
                          </StatusPill>
                        </div>
                        {issues.map((issue) => {
                          const action = issueAction?.(issue);
                          return (
                            <div className={styles.issueRow} key={`${issue.kind}:${issue.referenceId}`}>
                              <span>{issue.label}</span>
                              {action ? (
                                <Button
                                  intent="link"
                                  compactAction
                                  disabled={closing.isPending}
                                  onPress={action.onPress}
                                >
                                  {t(action.label)}
                                  <ArrowRight size={15} color="$actionTextThemed" />
                                </Button>
                              ) : (
                                <Text muted fontSize={13}>
                                  {t('Cần người có quyền xử lý mục này.')}
                                </Text>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </section>
              <aside className={`${surface.card} ${styles.closeSummary}`} aria-label={t('Xác nhận chốt ngày')}>
                <div className={styles.dateSummary}>
                  <span>{t('Ngày đang mở')}</span>
                  <strong>{label(data.businessDate)}</strong>
                  <Text muted fontSize={13}>
                    {t('Các giao dịch hiện được ghi nhận vào ngày này.')}
                  </Text>
                </div>
                <div className={styles.dateSummary}>
                  <span>{t('Ngày tiếp theo')}</span>
                  <strong>{label(addDays(data.businessDate, 1))}</strong>
                  <Text muted fontSize={13}>
                    {t('Sau khi chốt, giao dịch mới sẽ được ghi vào ngày này.')}
                  </Text>
                </div>
                <div
                  className={styles.eligibility}
                  data-ready={
                    !data.issues.length &&
                    data.native &&
                    data.businessDate <= data.latestClosableDate &&
                    !checklist.isError &&
                    !checklist.isFetching
                      ? ''
                      : undefined
                  }
                >
                  <Text fontWeight="600">
                    {checklist.isError
                      ? t('Cần kiểm tra lại dữ liệu')
                      : checklist.isFetching
                        ? t('Đang kiểm tra…')
                        : data.issues.length
                          ? t('Còn {0} mục cần xử lý', String(data.issues.length))
                          : data.businessDate > data.latestClosableDate
                            ? t('Chưa đến giờ chốt')
                            : !data.native
                              ? t('Dùng PMS bên ngoài')
                              : t('Đã sẵn sàng chốt ngày')}
                  </Text>
                  {data.native && data.businessDate > data.latestClosableDate && (
                    <div className={styles.closeTime}>
                      <Clock size={20} color="$actionWarningTextThemed" />
                      <div>
                        <strong>
                          {t(
                            'Chốt từ {0} · {1}',
                            zonedTime(data.closableFrom, timeZone),
                            formatZonedDate(data.closableFrom, intl, timeZone),
                          )}
                        </strong>
                        <Text muted fontSize={13}>
                          {t('Giờ chốt của cơ sở: {0} sáng hôm sau.', zonedTime(data.closableFrom, timeZone))}
                        </Text>
                        {canReadPolicy && (
                          <Text muted fontSize={13}>
                            {t('Nguồn: Cấu hình khách sạn → Quy định vận hành → Ca thu ngân')}
                          </Text>
                        )}
                      </div>
                    </div>
                  )}
                  {!data.native && (
                    <Text muted fontSize={13}>
                      {t('Khách sạn dùng PMS bên ngoài; StayFlow không chốt ngày tại đây.')}
                    </Text>
                  )}
                </div>
                {canClose && data.native ? (
                  <Button
                    disabled={
                      closing.isPending ||
                      checklist.isError ||
                      checklist.isFetching ||
                      data.issues.length > 0 ||
                      data.businessDate > data.latestClosableDate
                    }
                    onPress={() => {
                      closing.reset();
                      setNote('');
                      setDate(data.businessDate);
                    }}
                  >
                    <LockKeyhole size={17} color="$primaryForeground" />
                    {t('Chốt ngày {0}', label(data.businessDate))}
                  </Button>
                ) : data.native ? (
                  <Text muted>{t('Bạn có thể xem checklist; cần quyền chốt ngày để hoàn tất.')}</Text>
                ) : null}
                <Button
                  intent="link"
                  disabled={closing.isPending || checklist.isFetching}
                  onPress={() => void checklist.refetch()}
                >
                  <RefreshCw size={16} color="$actionTextThemed" />
                  {t('Kiểm tra lại')}
                </Button>
              </aside>
            </div>
          </>
        )}
        {closing.isError && (
          <ToastNotice
            eventKey={closing.error}
            action={date ? { label: t('Thử lại'), onPress: () => void submit() } : undefined}
          >
            {message(requestError(closing.error))}
          </ToastNotice>
        )}
        {closing.isSuccess && (
          <ToastNotice tone="success" eventKey={closing.data}>
            {t('Đã chốt ngày {0}.', label(closing.data.businessDate))}
          </ToastNotice>
        )}
        {date && (
          <DesktopOverlay
            mode="dialog"
            title={t('Chốt ngày {0}?', label(date))}
            onClose={requestClose}
            footer={
              <>
                <Button intent="outline" disabled={closing.isPending} onPress={requestClose}>
                  {t('Quay lại')}
                </Button>
                <Button disabled={closing.isPending || !canClose || !data?.native} onPress={() => void submit()}>
                  {t(closing.isPending ? 'Đang chốt…' : 'Xác nhận chốt ngày')}
                </Button>
              </>
            }
          >
            <YStack gap={12}>
              <Text>
                {t('Giao dịch của ngày đã chốt giữ nguyên lịch sử. Điều chỉnh phát sinh được ghi vào ngày đang mở.')}
              </Text>
              <Text>{t('Thao tác này không kết thúc ca làm việc của nhân viên.')}</Text>
              <Input
                aria-label={t('Ghi chú chốt ngày')}
                placeholder={t('Ghi chú (không bắt buộc)')}
                value={note}
                maxLength={500}
                disabled={closing.isPending}
                onChangeText={setNote}
              />
            </YStack>
          </DesktopOverlay>
        )}
        {discard && (
          <DesktopOverlay
            mode="dialog"
            title={t('Bỏ ghi chú và đóng?')}
            onClose={() => setDiscard(false)}
            footer={
              <>
                <Button intent="outline" onPress={() => setDiscard(false)}>
                  {t('Tiếp tục chỉnh sửa')}
                </Button>
                <Button intent="danger" onPress={reset}>
                  {t('Bỏ bản nháp')}
                </Button>
              </>
            }
          >
            <Text muted>{t('Đóng hộp thoại không gửi thêm lệnh chốt. Ghi chú đã nhập sẽ không được giữ.')}</Text>
          </DesktopOverlay>
        )}
      </YStack>
    </section>
  );
}
