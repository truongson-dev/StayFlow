import type { EventStreamClient, HttpClient } from '@repo/shared/api';
import { Button } from '@di/ui';
import { useEffect, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createProcessActivitySubscription,
  processActivityQueryOptions,
  processMapQueryOptions,
  processMapKeys,
  processReportQueryOptions,
  processSummariesQueryOptions,
  processWorkforceQueryOptions,
  staffPerformanceQueryOptions,
  isCustomPeriod,
  type ProcessActivityConnectionStatus,
  type ProcessPeriod,
} from '@repo/entities/process-map';
import { liveWorkflowWorkspace, workflowDailyCsv } from '../model/process-workspace-live';
import { workflowSources } from '../model/process-workflow-sources';
import { useShownProcessReports } from '../model/use-shown-process-reports';
import { ProcessWorkspace, type WorkspaceView } from './process-workspace';
import { ProcessDayCases } from './process-day-cases';
import { ProcessRunningCase } from './process-running-case';
import { ProcessPeakHours } from './process-peak-hours';
import { ProcessStandardSettings, type ProcessSettingsTarget } from './process-standard-settings';
import { processStandardGroup } from '../model/process-standard-rows';
import { periodLabel } from '../model/process-period-label';
import { configurationDetailQueryOptions } from '@repo/entities/configuration';
import { useConsoleText } from '@/shared/i18n';
import { formatDateTime } from '@/shared/lib';

function processIdOf(view: string) {
  try {
    return decodeURIComponent(view);
  } catch {
    return view;
  }
}

interface OwnerWorkflowPageProps {
  client: HttpClient;
  streamClient: EventStreamClient;
  sessionScope: string;
  accommodationId: string;
  view: string;
  onNavigate: (path: string) => void;
  timeZone?: string;
}

export function OwnerWorkflowPage(props: OwnerWorkflowPageProps) {
  return <LiveWorkflowPage {...props} />;
}

const supported = ['Process_CheckIn', 'Process_Checkout', 'Process_GuestServiceRequest'];

function LiveWorkflowPage({
  client,
  streamClient,
  sessionScope,
  accommodationId,
  view,
  timeZone,
}: OwnerWorkflowPageProps) {
  const { t, intl } = useConsoleText();
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<ProcessPeriod>({ days: 1 });
  const [settings, setSettings] = useState<{ open: boolean; target?: ProcessSettingsTarget }>({ open: false });
  const days = period.days;
  const custom = isCustomPeriod(period);
  // Today alone is read with the week around it, so it always has earlier days to be compared with. A span chosen by
  // dates is read as it is and has nothing to be compared with.
  const fetched: ProcessPeriod = !custom && days === 1 ? { days: 7 } : period;
  const [connections, setConnections] = useState<Record<string, ProcessActivityConnectionStatus>>({});
  const [now, setNow] = useState(() => Date.now());
  // Which tab is shown: the processing clocks tick only on the live one, and staff load is read only for its own tab.
  // The workspace restarts on the live tab whenever the route's process changes.
  const [shown, setShown] = useState<{ view: string; tab: WorkspaceView }>({ view, tab: 'live' });
  const tab = shown.view === view ? shown.tab : 'live';
  const summaries = useQuery(processSummariesQueryOptions(client, sessionScope, accommodationId, false));
  const policy = useQuery(
    configurationDetailQueryOptions(client, sessionScope, accommodationId, 'business-policies', 'process.monitoring'),
  );
  const ids = (summaries.data?.items ?? []).map((item) => item.processId).filter((id) => supported.includes(id));
  const maps = useQueries({
    queries: ids.map((id) => processMapQueryOptions(client, sessionScope, accommodationId, id, false)),
  });
  const activities = useQueries({
    queries: ids.map((id) => processActivityQueryOptions(sessionScope, accommodationId, id)),
  });
  const reports = useShownProcessReports({
    client,
    sessionScope,
    accommodationId,
    processIds: ids,
    chosen: fetched,
  });
  // The engine picks the standard's window from the span read (1 day: the last 7 days, 7 days: the last 30), so
  // today's standards come from a one-day read even though its rows come from the week.
  const dayStandards = useQueries({
    queries: ids.map((id) => ({
      ...processReportQueryOptions(client, sessionScope, accommodationId, id, { days: 1 }),
      enabled: !custom && days === 1,
    })),
  });
  const workforce = useQueries({
    queries: ids.map((id) => processWorkforceQueryOptions(client, sessionScope, accommodationId, id, 0, true, 50)),
  });
  const [staffDrawerOpen, setStaffDrawerOpen] = useState(false);
  const performance = useQuery({
    ...staffPerformanceQueryOptions(client, sessionScope, accommodationId, period),
    enabled: tab === 'staff' || staffDrawerOpen,
  });
  const streamIds = ids.filter((_, index) => maps[index]?.data?.analysisEnabled).join('|');
  // Only advance the visible processing clocks. No HTTP request or historical calculation per tick.
  useEffect(() => {
    if (!streamIds || tab !== 'live') return;
    const tick = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    tick();
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [streamIds, tab]);
  useEffect(() => {
    const subscriptions = streamIds
      .split('|')
      .filter(Boolean)
      .map((processId) => {
        let refresh: ReturnType<typeof setTimeout> | undefined;
        const subscription = createProcessActivitySubscription({
          client: streamClient,
          queryClient,
          sessionScope,
          accommodationId,
          processId,
          onStatus: (status) => setConnections((current) => ({ ...current, [processId]: status })),
          onCompleted: () => {
            if (refresh !== undefined) return;
            refresh = setTimeout(() => {
              refresh = undefined;
              void queryClient.invalidateQueries(
                { queryKey: processMapKeys.layout(sessionScope, accommodationId, processId), exact: true },
                { cancelRefetch: false },
              );
              void queryClient.invalidateQueries(
                { queryKey: processMapKeys.report(sessionScope, accommodationId, processId) },
                { cancelRefetch: false },
              );
            }, 1000);
          },
        });
        return {
          start: subscription.start,
          stop: () => {
            clearTimeout(refresh);
            subscription.stop();
          },
        };
      });
    subscriptions.forEach((subscription) => {
      void subscription.start();
    });
    return () => {
      subscriptions.forEach((subscription) => subscription.stop());
    };
  }, [streamIds, streamClient, queryClient, sessionScope, accommodationId]);
  // A read that failed after the list was loaded leaves the loaded list on screen.
  if (summaries.data === undefined) {
    if (summaries.isPending) return <p role="status">{t('Đang tải quy trình…')}</p>;
    return (
      <p role="alert">
        {t('Chưa tải được quy trình.')}{' '}
        <button type="button" onClick={() => void summaries.refetch()}>
          {t('Thử lại')}
        </button>
      </p>
    );
  }
  const sources = workflowSources({
    maps,
    activities,
    reports,
    dayStandards: !custom && days === 1 ? dayStandards : undefined,
    workforce,
  });
  if (!sources.length && maps.some((map) => map.isPending))
    return <p role="status">{t('Đang tải sơ đồ quy trình…')}</p>;
  if (!sources.length && maps.some((map) => map.isError))
    return (
      <p role="alert">
        {t('Chưa tải được sơ đồ quy trình.')}{' '}
        <button
          type="button"
          onClick={() => {
            maps.forEach((map) => {
              void map.refetch();
            });
          }}
        >
          {t('Thử lại')}
        </button>
      </p>
    );
  const unavailable = reports.some((report) => report.isError || report.data?.available === false);
  // A report written for another version of the diagram cannot be matched to its steps, so it is left out of the page.
  const outdated = ids.some((_, index) => {
    const report = reports[index]?.data;
    const map = maps[index]?.data;
    return report?.available !== false && report != null && map != null && report.processVersion !== map.processVersion;
  });
  const notice =
    [
      unavailable ? t('Số liệu theo ngày chưa sẵn sàng.') : null,
      outdated ? t('Có báo cáo thuộc phiên bản quy trình cũ nên chưa được hiển thị.') : null,
      workforce.some((query) => query.isError) ? t('Chưa tải đủ danh sách nhân viên.') : null,
      maps.some((query) => query.isError) ? t('Chưa tải đủ sơ đồ quy trình.') : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  // A stream whose subscription has not reported yet is still connecting, not lost.
  const liveStatus = Object.fromEntries(
    streamIds
      .split('|')
      .filter(Boolean)
      .map((processId) => [processId, connections[processId] ?? 'connecting'] as const),
  );
  const data = liveWorkflowWorkspace(sources, notice, now, (instant) => formatDateTime(instant, intl, timeZone));
  const reportUpdatedAt = reports.filter((report) => report.data?.available).map((report) => report.dataUpdatedAt);
  data.observedAt = reportUpdatedAt.length ? new Date(Math.min(...reportUpdatedAt)).toISOString() : null;
  for (const entry of policy.data?.value?.entries ?? []) {
    const process = sources.find(
      (source) => source.map.processId === entry.processId && source.map.processVersion === entry.processVersion,
    );
    if (!process) continue;
    const reportsByStep = entry.metricType === 'WAITING' ? data.waitingReports : data.reports;
    const report = reportsByStep?.[`${entry.processId}:${entry.elementId}`];
    if (report) report.thresholdSeconds = entry.thresholdSeconds;
  }
  function exportReport() {
    const url = URL.createObjectURL(new Blob([workflowDailyCsv(sources)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = custom
      ? `workflow-daily-${period.from}-${period.to}.csv`
      : `workflow-daily-${fetched.days}-days.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <ProcessWorkspace
      key={view}
      data={data}
      period={period}
      onPeriodChange={setPeriod}
      onViewChange={(next) => setShown({ view, tab: next })}
      timeZone={timeZone}
      staffPerformance={{
        data: performance.data,
        pending: performance.isPending,
        failed: performance.isError,
        retry: () => void performance.refetch(),
      }}
      onStaffDrawerChange={setStaffDrawerOpen}
      liveStatus={liveStatus}
      initialProcessId={processIdOf(view) || undefined}
      renderCases={(context) => (
        <ProcessDayCases
          key={`${sessionScope}:${accommodationId}:${context.processId}`}
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          timeZone={timeZone}
          {...context}
        />
      )}
      renderCase={(context) => (
        <ProcessRunningCase
          key={`${sessionScope}:${accommodationId}:${context.caseId}`}
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          timeZone={timeZone}
          {...context}
        />
      )}
      renderPeakHours={(context) => (
        <ProcessPeakHours
          key={`${sessionScope}:${accommodationId}:${context.processId}`}
          client={client}
          sessionScope={sessionScope}
          accommodationId={accommodationId}
          {...context}
        />
      )}
      onOpenSettings={(target) => setSettings({ open: true, target })}
      toolbar={
        <>
          <ProcessStandardSettings
            client={client}
            sessionScope={sessionScope}
            accommodationId={accommodationId}
            groups={sources.map((source) =>
              processStandardGroup(source.map, source.report, policy.data?.value?.entries),
            )}
            policy={policy.data}
            policyFailed={policy.isError}
            retryPolicy={() => void policy.refetch()}
            windowLabel={periodLabel(fetched, t)}
            open={settings.open}
            target={settings.target}
            onOpenChange={(open) => setSettings({ open })}
          />
          <Button
            intent="outline"
            onPress={exportReport}
            disabled={
              sources.length !== ids.length || !sources.length || !sources.every((source) => source.report?.available)
            }
          >
            {t('Xuất CSV')}
          </Button>
        </>
      }
    />
  );
}
