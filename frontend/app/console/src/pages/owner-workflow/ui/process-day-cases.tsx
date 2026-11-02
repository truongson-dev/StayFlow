import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { Button, Input, LoadFailedState, Search, StatusPill, Text, XStack } from '@di/ui';
import { Pagination, SelectField, surfaceStyles as surface } from '@di/ui/desktop.web';
import { ConsoleSearchFilters as SearchFilters } from '@/shared/ui';
import { memo, useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import {
  processCasesQueryOptions,
  type ProcessCaseItem,
  type ProcessCaseStatusFilter,
  processPeriodKey,
  type ProcessPeriod,
} from '@repo/entities/process-map';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';
import { caseCode } from '../model/process-case-code';
import {
  CASE_CHIP_LABEL,
  CASE_CHIP_TONE,
  CASE_SEARCH_MAX,
  CASE_STATUS_FILTERS,
  caseChip,
  caseStepLabel,
  type CaseChip,
} from '../model/process-case-rows';
import { durationText } from '../model/duration-text';
import { initialsOf } from '../model/staff-performance-view';
import type { CaseStepStandard } from '../model/process-case-detail';
import { ProcessCaseDrawer } from './process-case-drawer';
import styles from './process-live.module.css';

const SEARCH_DELAY_MS = 350;
/** Cases per page: a short list the eye can take in at once. */
const PAGE_SIZE = 5;

/**
 * The cases (lượt) of the viewed process in the viewed period, read from the server a page at a time. The server
 * searches, filters by status and orders them (running first, the longest running at the top, then the newest
 * finished), so the list never re-sorts what it was given.
 */
export const ProcessDayCases = memo(function ProcessDayCases({
  client,
  sessionScope,
  accommodationId,
  processId,
  period,
  timeZone,
  lateCaseIds,
  stepName,
  standardOf,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  processId: string;
  period: ProcessPeriod;
  timeZone?: string;
  /** Cases a live clock reads as late right now; only a running case can be marked with it. */
  lateCaseIds: ReadonlySet<string>;
  /** Name of a step the server sent without a label. */
  stepName: (elementId: string) => string | undefined;
  /** Processing standard of a step, which a finished step of an opened case is judged by. */
  standardOf: (elementId: string) => CaseStepStandard | undefined;
}) {
  const { t, intl } = useConsoleText();
  const [search, setSearch] = useState('');
  const [needle, setNeedle] = useState('');
  const [status, setStatus] = useState<ProcessCaseStatusFilter>('ALL');
  const [page, setPage] = useState(0);
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const periodKey = processPeriodKey(period);
  // The search goes to the server once typing pauses, from the first page.
  useEffect(() => {
    const timer = setTimeout(() => {
      setNeedle(search.trim());
      setPage(0);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);
  // Another process or period is another list.
  useEffect(() => {
    setPage(0);
    setOpenCaseId(null);
  }, [processId, periodKey]);
  const cases = useQuery({
    ...processCasesQueryOptions(client, sessionScope, accommodationId, {
      processId,
      period,
      status,
      search: needle,
      page,
      size: PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  });
  const total = cases.data?.total ?? 0;
  // Cases that finished while the reader was on a later page can leave it past the end.
  useEffect(() => {
    if (cases.data && page > 0 && page * PAGE_SIZE >= cases.data.total) {
      setPage(Math.max(0, Math.ceil(cases.data.total / PAGE_SIZE) - 1));
    }
  }, [cases.data, page]);
  const filtering = !!needle || status !== 'ALL';
  const chipLabel = (chip: CaseChip) => t(CASE_CHIP_LABEL[chip]);
  const statusLabel: Record<ProcessCaseStatusFilter, string> = {
    ALL: t('Tất cả trạng thái'),
    RUNNING: t('Đang chạy'),
    COMPLETED: t('Đã xong'),
    ABORTED: t('Đã hủy'),
    UNKNOWN: t('Chưa rõ'),
  };
  const at = (instant?: string | null) => formatDateTime(instant, intl, timeZone, false);
  const chipOf = (item: ProcessCaseItem) => caseChip(item, lateCaseIds.has(item.caseId));
  const opened = cases.data?.items.find((item) => item.caseId === openCaseId);
  return (
    <section className={surface.list} aria-label={t('Danh sách các lượt')}>
      <div data-console-toolbar="true" className={surface.toolbar}>
        <div data-console-toolbar="true" className={surface.toolbarRow}>
          <div className={surface.searchGroup}>
            <label className={`${surface.search} ${surface.searchWide}`}>
              <Search size={16} color="$muted" />
              <Input
                appearance="embedded"
                aria-label={t('Tìm lượt')}
                placeholder={t('Tìm theo mã lượt, bước hoặc người làm…')}
                value={search}
                onChangeText={(value) => setSearch(value.slice(0, CASE_SEARCH_MAX))}
              />
            </label>
            <SearchFilters label={t('Lọc')} closeLabel={t('Đóng')} count={status !== 'ALL' ? 1 : 0}>
              <div className={surface.filter}>
                <SelectField
                  appearance="popover"
                  accessibilityLabel={t('Lọc theo trạng thái')}
                  value={status}
                  onValueChange={(value) => {
                    setStatus(value as ProcessCaseStatusFilter);
                    setPage(0);
                  }}
                  options={CASE_STATUS_FILTERS.map((value) => ({ value, label: statusLabel[value] }))}
                />
              </div>
            </SearchFilters>
          </div>
        </div>
      </div>
      <div className={surface.tableFlat}>
        {cases.isError && !cases.data ? (
          <LoadFailedState message={t('Chưa tải được danh sách lượt.')} onRetry={() => void cases.refetch()} />
        ) : cases.isPending ? (
          <Text muted>{t('Đang tải…')}</Text>
        ) : (
          <DataTable
            fit
            appearance="flat"
            filtered={filtering}
            emptyMessage={t('Không có lượt nào trong khoảng này')}
            label={t('Bảng các lượt: mã lượt, bước, người làm, bắt đầu, xong lúc, thời gian, trạng thái')}
            rows={cases.data?.items ?? []}
            rowKey={(row) => `${row.processId}:${row.caseId}`}
            columns={[
              {
                key: 'case',
                title: t('Mã lượt'),
                width: 130,
                // The dot repeats the status chip's colour; the chip says it in words, so colour never stands alone.
                render: (row) => (
                  <XStack gap={8} alignItems="center">
                    <i className={styles.caseDot} data-state={chipOf(row)} title={chipLabel(chipOf(row))} aria-hidden />
                    <Button intent="link" justifyContent="flex-start" onPress={() => setOpenCaseId(row.caseId)}>
                      {caseCode(row.caseId)}
                    </Button>
                  </XStack>
                ),
              },
              {
                key: 'step',
                title: t('Bước'),
                width: 190,
                render: (row) => <Text numberOfLines={1}>{caseStepLabel(row, stepName)}</Text>,
              },
              {
                key: 'owner',
                title: t('Người làm'),
                width: 170,
                render: (row) =>
                  row.assigneeName ? (
                    <XStack gap={10} alignItems="center">
                      <i className={styles.avatar}>{initialsOf(row.assigneeName)}</i>
                      <Text numberOfLines={1}>{row.assigneeName}</Text>
                    </XStack>
                  ) : (
                    <Text>—</Text>
                  ),
              },
              { key: 'start', title: t('Bắt đầu lúc'), width: 120, render: (row) => <Text>{at(row.startedAt)}</Text> },
              { key: 'end', title: t('Xong lúc'), width: 120, render: (row) => <Text>{at(row.endedAt)}</Text> },
              {
                key: 'took',
                title: t('Thời gian'),
                width: 150,
                // Only a case that ended has a duration, and it carries no colour: the standards belong to steps.
                render: (row) => <Text>{row.status === 'RUNNING' ? '—' : durationText(row.durationSeconds, t)}</Text>,
              },
              {
                key: 'state',
                title: t('Trạng thái'),
                width: 120,
                render: (row) => (
                  <StatusPill compact tone={CASE_CHIP_TONE[chipOf(row)]}>
                    {chipLabel(chipOf(row))}
                  </StatusPill>
                ),
              },
            ]}
          />
        )}
      </div>
      <div data-console-toolbar="true" className={surface.footer}>
        <span>
          {cases.data && total > 0 ? t('Hiển thị {0}/{1} lượt', cases.data.items.length, total) : null}
          {cases.isFetching && cases.data ? ` · ${t('Đang tải…')}` : null}
          {cases.isError && cases.data ? ` · ${t('Chưa cập nhật được danh sách lượt.')}` : null}
        </span>
        {cases.isError && cases.data && (
          <Button intent="link" onPress={() => void cases.refetch()}>
            {t('Thử lại')}
          </Button>
        )}
        <Pagination
          page={page}
          size={PAGE_SIZE}
          total={total}
          showRange={false}
          onPage={setPage}
          disabled={cases.isFetching}
        />
      </div>
      {opened && (
        <ProcessCaseDrawer
          item={opened}
          chip={chipOf(opened)}
          timeZone={timeZone}
          stepName={stepName}
          standardOf={standardOf}
          onClose={() => setOpenCaseId(null)}
        />
      )}
    </section>
  );
});
