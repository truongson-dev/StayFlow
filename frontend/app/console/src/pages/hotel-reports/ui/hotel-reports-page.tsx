import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { useEffect, useState, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  LoadFailedState,
  ToastNotice,
  Button,
  Checkbox,
  DateRangePicker,
  Download,
  FieldGroup,
  FormScope,
  Tabs,
  Text,
  XStack,
  YStack,
  useForm,
  type FocusableControl,
} from '@di/ui';
import { SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import type { HttpClient } from '@repo/shared/api';
import { formatBusinessDate, formatBusinessMonth, translateFieldErrors } from '@repo/shared/lib';
import { reportCatalogQueryOptions, reportQueryOptions, type Report } from '@repo/entities/report';
import {
  exportReportFieldErrors,
  exportReportFieldOrder,
  exportReportMutationOptions,
} from '@repo/features/export-report';
import { useConsoleText } from '@/shared/i18n';
import { requestError, useFollowingToday, useHotelToday } from '@/shared/lib';
import { saveConsoleFile } from '@/shared/platform';
import {
  defaultReportRange,
  followReportRange,
  reportRange,
  formatReportCell,
  isReportRangeValid,
  reportBasisLabels,
  reportColumnMinWidth,
  reportColumnLabel,
  reportTitle,
  revenueOriginHint,
  type BusinessRange,
} from '../model/report-table';
import { NightAuditPanel } from './night-audit-panel';
import { BusinessDayPanel, type BusinessDayIssueAction } from './business-day-panel';
import type { BusinessDayIssue } from '@repo/entities/business-day';
import { staffCollectionQueryOptions } from '@repo/entities/staff';
import { noStaffNames, staffNameMap } from '@/shared/lib';
import { BusinessDayHistoryPanel } from './business-day-history-panel';
import styles from './hotel-reports.module.css';
import { ReportOverview } from './report-overview';
import { previousReportRange } from '../model/report-overview';
import { reportColumnHelp } from '../model/report-help';

/**
 * Reports over an inclusive range of hotel business days, their xlsx export and the read-only night audit.
 * Titles, groups and column labels are the backend's Vietnamese copy, translated through the catalog.
 */
export function HotelReportsPage({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  can,
  issueAction,
  initialTab,
  onTabChange,
  onOpenReservation,
  onOpenBooking,
  lowStockDate,
  onClearAttention,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  can: (permission: string) => boolean;
  issueAction?: (issue: BusinessDayIssue) => BusinessDayIssueAction | undefined;
  initialTab?: 'reports' | 'audit' | 'closing';
  onTabChange?: (tab: 'reports' | 'audit' | 'closing') => void;
  onOpenReservation?: (id: string) => void;
  onOpenBooking?: (id: string) => void;
  lowStockDate?: string;
  onClearAttention?: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const reportDates = {
    day: (date: string) => formatBusinessDate(date, intl),
    month: (date: string) => formatBusinessMonth(date, intl),
  };
  const deps = { client, sessionScope, accommodationId };
  // The hotel's day, turning over at its midnight; the default range moves with it until the viewer picks dates.
  const today = useHotelToday(timeZone);
  const [tab, setTab] = useState<'reports' | 'audit' | 'closing'>(initialTab ?? 'reports');
  useEffect(() => setTab(initialTab ?? 'reports'), [initialTab]);
  const reportAllowed = can('reporting.report.read');
  const auditAllowed = can('reporting.night_audit.read');
  const closingAllowed = can('finance.business_day.read');
  const tabs = [
    ...(reportAllowed ? [{ value: 'reports' as const, label: t('Báo cáo') }] : []),
    ...(auditAllowed ? [{ value: 'audit' as const, label: t('Kiểm toán đêm') }] : []),
    ...(closingAllowed ? [{ value: 'closing' as const, label: t('Chốt ngày kinh doanh') }] : []),
  ];
  const lowStock = lowStockDate !== undefined;
  const activeTab = lowStock ? 'reports' : (tabs.find((item) => item.value === tab)?.value ?? tabs[0]?.value);
  const canReadStaff = can('staff.account.read');
  const staff = useQuery({
    ...staffCollectionQueryOptions(deps),
    enabled: closingAllowed && activeTab === 'closing' && canReadStaff,
    select: staffNameMap,
  });
  const [selected, setSelected] = useState<string>();
  const [picked, setRange] = useFollowingToday<BusinessRange>(today, defaultReportRange, followReportRange);
  const [lowStockOnly, setLowStockOnly] = useState(lowStock);
  const preserveLowStockOnClear = useRef(false);
  useEffect(() => {
    if (lowStock) {
      setTab('reports');
      setSelected('inventory');
      setRange({ start: lowStockDate, end: lowStockDate });
      preserveLowStockOnClear.current = false;
      setLowStockOnly(true);
    } else if (preserveLowStockOnClear.current) {
      preserveLowStockOnClear.current = false;
    } else {
      setLowStockOnly(false);
    }
  }, [lowStock, lowStockDate, setRange]);
  const catalog = useQuery({ ...reportCatalogQueryOptions(deps), enabled: reportAllowed });
  const key = lowStock ? 'inventory' : (selected ?? catalog.data?.[0]?.key);
  const range = lowStock ? { start: lowStockDate!, end: lowStockDate! } : reportRange(key, picked, today);
  const valid = isReportRangeValid(range) && (!lowStock || (range.start.length === 10 && range.end <= today));
  const report = useQuery({
    ...reportQueryOptions(deps, key ?? '', {
      from: range.start,
      to: range.end,
      ...(lowStockOnly ? { lowStock: true } : {}),
    }),
    enabled: reportAllowed && activeTab === 'reports' && !!key && valid,
  });
  const comparisonRange = previousReportRange(key, range);
  const previousReport = useQuery({
    ...reportQueryOptions(deps, key ?? '', {
      from: comparisonRange?.start ?? range.start,
      to: comparisonRange?.end ?? range.end,
    }),
    enabled: !lowStockOnly && reportAllowed && activeTab === 'reports' && !!comparisonRange && valid,
  });
  const exporting = useMutation(exportReportMutationOptions({ client, accommodationId }));
  const rangePicker = useRef<FocusableControl>(null);
  const exportForm = useForm({
    errors: translateFieldErrors(exportReportFieldErrors(valid), message),
    order: exportReportFieldOrder,
    busy: exporting.isPending,
  });
  const data = report.data;
  const basis = key ? reportBasisLabels[key] : undefined;
  // B95: an empty report shows no total row, only the empty message.
  const rows =
    data && data.rows.length
      ? [
          ...data.rows.map((cells, index) => ({ id: String(index), cells, total: false })),
          ...(Object.keys(data.totals).length ? [{ id: 'total', cells: data.totals, total: true }] : []),
        ]
      : [];
  const cellText = (column: Report['columns'][number], row: (typeof rows)[number]) =>
    row.total && column === data?.columns[0] && row.cells[column.key] == null
      ? t('Tổng cộng')
      : formatReportCell(column.key, column.kind, row.cells[column.key], intl, t, reportDates);
  if (lowStock && !reportAllowed) return <Text role="status">{t('Bạn không có quyền xem báo cáo.')}</Text>;
  return (
    <YStack gap={16} minWidth={0}>
      {tabs.length > 1 && (
        <Tabs
          items={tabs}
          value={activeTab ?? ''}
          onChange={(value) => {
            const next = value as typeof tab;
            setTab(next);
            if (lowStock && next !== 'reports') setLowStockOnly(false);
            onTabChange?.(next);
          }}
        />
      )}
      {activeTab === 'closing' && closingAllowed ? (
        <YStack gap={16} key={`${sessionScope}:${accommodationId}`}>
          <BusinessDayPanel
            key={`${sessionScope}:${accommodationId}`}
            {...deps}
            timeZone={timeZone}
            today={today}
            canClose={can('finance.business_day.close')}
            canReadPolicy={can('configuration.business_policy.read')}
            issueAction={issueAction}
          />
          <BusinessDayHistoryPanel
            {...deps}
            timeZone={timeZone}
            staffNames={canReadStaff ? (staff.data ?? noStaffNames) : noStaffNames}
          />
        </YStack>
      ) : activeTab === 'audit' && auditAllowed ? (
        <NightAuditPanel
          {...deps}
          timeZone={timeZone}
          today={today}
          canReadReservations={can('reservation.reservation.read')}
          canReadBookings={can('booking.booking.read')}
          onOpenReservation={onOpenReservation}
          onOpenBooking={onOpenBooking}
        />
      ) : reportAllowed ? (
        <div className={styles.layout}>
          <div data-console-toolbar="true" className={styles.reportControls}>
            <div className={styles.reportChoice}>
              <label htmlFor="report-kind">{t('Loại báo cáo')}</label>
              <SelectField
                id="report-kind"
                accessibilityLabel={t('Loại báo cáo')}
                value={key ?? ''}
                options={(catalog.data ?? []).map((entry) => ({
                  value: entry.key,
                  label: t(reportTitle(entry.key, entry.title)),
                  group: t(entry.group),
                }))}
                disabled={catalog.isPending || !catalog.data?.length}
                onValueChange={(value) => {
                  setSelected(value);
                  if (lowStock) {
                    setRange(range);
                    setLowStockOnly(false);
                    onClearAttention?.();
                  }
                  exporting.reset();
                }}
              />
            </div>
            <div className={styles.reportDates}>
              <span>{t('Khoảng thời gian')}</span>
              <FormScope form={exportForm}>
                <FieldGroup control={rangePicker} name="range" label={t('Khoảng ngày')}>
                  <DateRangePicker
                    ref={rangePicker}
                    label={t('Khoảng ngày')}
                    value={range}
                    max={today}
                    invalid={!!exportForm.error('range')}
                    onValueChange={(value) => {
                      setRange(value);
                      if (lowStock) {
                        preserveLowStockOnClear.current = true;
                        onClearAttention?.();
                      }
                      exporting.reset();
                    }}
                  />
                </FieldGroup>
              </FormScope>
            </div>
            {key === 'inventory' && (
              <XStack gap={8} alignItems="center">
                <Checkbox
                  aria-label={t('Chỉ hàng sắp hết')}
                  checked={lowStockOnly}
                  onCheckedChange={(checked) => {
                    setSelected('inventory');
                    setRange(range);
                    setLowStockOnly(checked === true);
                    if (lowStock) onClearAttention?.();
                  }}
                />
                <Text>{t('Chỉ hàng sắp hết')}</Text>
              </XStack>
            )}
            {can('reporting.report.export') && (
              <Button
                intent="ghost"
                disabled={!key || exporting.isPending}
                onPress={() =>
                  exportForm.submit(
                    () =>
                      key &&
                      exporting.mutate(
                        { key, from: range.start, to: range.end, ...(lowStockOnly ? { lowStock: true } : {}) },
                        { onSuccess: ({ blob, filename }) => saveConsoleFile(blob, filename) },
                      ),
                  )
                }
              >
                <Download size={16} color="$actionTextThemed" />
                {exporting.isPending ? t('Đang xuất…') : t('Xuất Excel')}
              </Button>
            )}
          </div>
          {catalog.isPending && <Text muted>{t('Đang tải danh sách báo cáo…')}</Text>}
          {catalog.isError && (
            <>
              <ToastNotice
                action={{ label: t('Thử lại'), onPress: () => void catalog.refetch() }}
                eventKey={catalog.error}
              >
                {message(requestError(catalog.error))}
              </ToastNotice>
              {!catalog.data && (
                <LoadFailedState
                  message={t('Chưa tải được danh sách báo cáo.')}
                  onRetry={() => void catalog.refetch()}
                />
              )}
            </>
          )}
          {valid && data && (
            <ReportOverview
              report={data}
              previousReport={previousReport.isSuccess && !previousReport.isError ? previousReport.data : undefined}
            />
          )}
          <section className={surface.list} aria-label={data ? t(reportTitle(data.key, data.title)) : t('Báo cáo')}>
            <h2 className={surface.toolbarTitle}>
              {t('Chi tiết')} ·{' '}
              {t(reportTitle(key ?? '', catalog.data?.find((entry) => entry.key === key)?.title ?? 'Báo cáo'))}
            </h2>
            {!valid && (
              <ToastNotice tone="error">
                {t('Khoảng ngày không hợp lệ: tối đa 366 ngày và ngày bắt đầu không sau ngày kết thúc.')}
              </ToastNotice>
            )}
            {exporting.isError && (
              <ToastNotice tone="error" eventKey={exporting.error}>
                {message(requestError(exporting.error))}
              </ToastNotice>
            )}
            {valid && report.isError && (
              <>
                <ToastNotice
                  action={{ label: t('Thử lại'), onPress: () => void report.refetch() }}
                  eventKey={report.error}
                >
                  {message(requestError(report.error))}
                </ToastNotice>
                {!data && (
                  <LoadFailedState message={t('Chưa tải được báo cáo.')} onRetry={() => void report.refetch()} />
                )}
              </>
            )}
            {valid && key && report.isPending && <Text muted>{t('Đang tải báo cáo…')}</Text>}
            {valid && data && rows.length > 0 && (
              <div className={surface.tableFlat}>
                {/* B82: every column is at least as wide as its content; a table wider than the card scrolls. */}
                <DataTable
                  fit
                  appearance="flat"
                  label={data.columns.map((column) => t(reportColumnLabel(key, column))).join(', ')}
                  rows={rows}
                  rowKey={(row) => row.id}
                  columns={data.columns.map((column) => {
                    const help = reportColumnHelp(key, column.key, t);
                    return {
                      key: column.key,
                      title: t(reportColumnLabel(key, column)),
                      help,
                      width: column.kind === 'text' ? 180 : 140,
                      minWidth: reportColumnMinWidth(
                        column.kind,
                        t(reportColumnLabel(key, column)),
                        rows.map((row) => cellText(column, row)),
                        !!help,
                      ),
                      align: column.kind === 'text' ? ('left' as const) : ('right' as const),
                      render: (row: (typeof rows)[number]) => (
                        <Text fontWeight={row.total ? '700' : '400'}>{cellText(column, row)}</Text>
                      ),
                    };
                  })}
                />
              </div>
            )}
            {valid && data && data.rows.length === 0 && (
              <Text muted>{t('Không có dữ liệu trong khoảng ngày này.')}</Text>
            )}
            {basis && (
              <details className={styles.basis}>
                <summary>{t('Cách tính báo cáo')}</summary>
                <Text muted fontSize={13}>
                  {t(basis)}
                </Text>
                {['revenue-daily', 'revenue-monthly', 'by-source', 'guests'].includes(key ?? '') && (
                  <Text muted fontSize={13}>
                    {t(revenueOriginHint)}
                  </Text>
                )}
              </details>
            )}
          </section>
        </div>
      ) : null}
    </YStack>
  );
}
