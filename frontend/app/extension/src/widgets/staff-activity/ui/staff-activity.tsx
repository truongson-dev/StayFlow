import { FilterDialog } from '@di/ui/option-dialog.web';
import { activityDatePresets, activityPresetRange, activityCustomRange } from '../model/activity-date-range';
import { applicationColorCss } from '@di/ui';
import { formatStayClock, formatStayDay, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { zonedDate } from '@repo/shared/lib';
import { useState, type ComponentType } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  SoftPagination,
  ArrowLeft,
  Button,
  DateRangePicker,
  SelectField,
  Text,
  XStack,
  YStack,
  Clock,
  CheckCircle,
  ChevronDown,
} from '@di/ui';
import { accommodationQueryOptions, accommodationTimeZone, roomQueryOptions } from '@repo/entities/property';
import { staffAccessQueryOptions } from '@repo/entities/access';
import { staffActivityLabel } from '@repo/entities/staff';
import type { WorkShift } from '@repo/entities/staff';
import type { CreateTaskDependencies } from '@repo/features/create-task';
import { useShiftTaskProgress } from '../model/use-shift-task-progress';
import { useActivityTaskSummary } from '../model/use-activity-task-summary';
import { useRecentStaffActivities } from '../model/use-recent-staff-activities';
import { useStaffActivityHistory } from '../model/use-staff-activity-history';
import { useActivityStaff } from '../model/use-activity-staff';

import { ActivityIcon } from './activity-icon';

export interface ActivityViewState {
  selectedId?: string;
  filterOpen: boolean;
  from: string;
  until: string;
  range: { from?: string; until?: string };
  cursors: Array<string | undefined>;
}

export function StaffActivity({
  Feedback,
  embedded = false,
  heading,
  dependencies: d,
  canReadStaff,
  canReadTasks,
  canReadRooms,
  canReadStaffAccess,
  canReadActivity,
  selfAccess,
  selfShift,
  onBack,
  staffId,
  initialView,
  onTask,
}: {
  Feedback: ComponentType<{ pending: boolean; error: unknown; empty?: boolean; loaded?: boolean; onRetry: () => void }>;
  embedded?: boolean;
  heading?: string;
  initialView?: ActivityViewState;
  onTask?: (id: string, view: ActivityViewState) => void;
  dependencies: CreateTaskDependencies;
  canReadStaff: boolean;
  canReadTasks: boolean;
  canReadRooms: boolean;
  canReadStaffAccess: boolean;
  canReadActivity: boolean;
  selfAccess?: { staffId: string; roleCodes: string[] };
  selfShift?: WorkShift | null;
  onBack?: () => void;
  staffId?: string;
}) {
  useUiLanguage();
  // The hotel clock: the shell reads the accommodation when the role may; this only observes that cached read.
  const timeZone = accommodationTimeZone(
    useQuery({ ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled: false }).data,
  );
  const [selectedId, setSelectedId] = useState(initialView ? initialView.selectedId : staffId);
  const [filterOpen, setFilterOpen] = useState(initialView?.filterOpen ?? false);
  const [datePending, setDatePending] = useState(false);
  const [draftPreset, setDraftPreset] = useState<(typeof activityDatePresets)[number] | 'custom'>('today');
  const [from, setFrom] = useState(initialView?.from ?? '');
  const [until, setUntil] = useState(initialView?.until ?? '');
  const [range, setRange] = useState<{ from?: string; until?: string }>(
    () => initialView?.range ?? activityPresetRange('today', timeZone),
  );
  const presetLabels = {
    today: translateUi('Hôm nay'),
    yesterday: translateUi('Hôm qua'),
    week: translateUi('7 ngày qua'),
    all: translateUi('Tất cả'),
  };
  const selectedPreset = activityDatePresets.find((value) => {
    const candidate = activityPresetRange(value, timeZone);
    return candidate.from === range.from && candidate.until === range.until;
  });
  const dateLabel = selectedPreset
    ? presetLabels[selectedPreset]
    : range.from && range.until
      ? `${formatStayDay(range.from, timeZone)} – ${formatStayDay(Date.parse(range.until) - 1, timeZone)}`
      : translateUi('Khoảng tùy chọn');
  const customRange = activityCustomRange(from, until, timeZone);
  const [cursors, setCursors] = useState<Array<string | undefined>>(initialView?.cursors ?? [undefined]);
  const openTask = (id: string) => onTask?.(id, { selectedId, filterOpen, from, until, range, cursors });
  const staff = useActivityStaff(d, canReadStaff && !embedded);
  const query = useStaffActivityHistory(
    d,
    selectedId,
    staff.data?.map((person) => person.id) ?? [],
    range,
    cursors.at(-1),
    canReadActivity && staff.isSuccess,
    canReadTasks,
  );
  const historyRoomIds = [
    ...new Set(query.data?.items.flatMap((item) => (item.task?.roomId ? [item.task.roomId] : [])) ?? []),
  ];
  const historyRooms = useQueries({
    queries: historyRoomIds.map((id) => ({
      ...roomQueryOptions(d.client, d.sessionScope, d.accommodationId, id),
      enabled: canReadRooms,
    })),
  });
  const historyRoomCodes = new Map(
    canReadRooms ? historyRooms.flatMap((room) => (room.data ? [[room.data.id, room.data.code] as const] : [])) : [],
  );
  const recent = useRecentStaffActivities(
    d,
    selectedId,
    staff.data?.map((person) => person.id) ?? [],
    range,
    canReadActivity && staff.isSuccess && !embedded,
    canReadTasks,
  );
  const summary = useActivityTaskSummary(d, selectedId, range, canReadTasks && !embedded, canReadRooms);
  const selectedAccess = useQueries({
    queries: (selectedId && !embedded && canReadStaffAccess && selectedId !== selfAccess?.staffId
      ? [selectedId]
      : []
    ).map((id) => staffAccessQueryOptions(d.client, d.sessionScope, d.accommodationId, id)),
  });
  const roleLabels: Record<string, string> = {
    receptionist: translateUi('Lễ tân'),
    manager: translateUi('Quản lý'),
    housekeeper: translateUi('Buồng phòng'),
    accountant: translateUi('Kế toán'),
    storekeeper: translateUi('Thủ kho'),
    owner: translateUi('Chủ cơ sở'),
  };
  const roleCodes = selectedId === selfAccess?.staffId ? selfAccess?.roleCodes : selectedAccess[0]?.data?.roleCodes;
  const roleLabel = roleCodes?.map((code) => roleLabels[code] ?? code).join(' · ');
  const visibleShift =
    selectedId === selfAccess?.staffId &&
    selfShift &&
    (!range.from || Date.parse(selfShift.expectedEndAt) > Date.parse(range.from)) &&
    (!range.until || Date.parse(selfShift.startedAt) < Date.parse(range.until))
      ? selfShift
      : null;
  const shiftProgress = useShiftTaskProgress(d, selectedId, visibleShift, canReadTasks && !embedded);
  const person = staff.data?.find((item) => item.id === selectedId);
  return (
    <YStack gap={0}>
      <XStack
        minHeight={28}
        flexWrap="wrap"
        alignItems="center"
        gap={8}
        backgroundColor="$background"
        style={!embedded ? { position: 'sticky', top: 0, zIndex: 1 } : undefined}
      >
        {onBack && (
          <Button intent="ghost" iconOnly aria-label={translateUi('Quay lại')} onPress={onBack}>
            {/* The desk shell's back control, as this page draws its own heading row. */}
            <ArrowLeft size={20} color="$actionTextThemed" />
          </Button>
        )}
        <Text
          id={embedded ? undefined : 'operation-heading'}
          tabIndex={-1}
          role="heading"
          aria-level={embedded ? 2 : 1}
          flex={1}
          fontSize={embedded ? 16 : 20}
          lineHeight={24}
          fontWeight="700"
        >
          {heading ?? (embedded ? translateUi('Hoạt động của tôi') : translateUi('Hoạt động'))}
        </Text>
        <Button
          minWidth={126}
          maxWidth="100%"
          intent="outline"
          iconAfter={<ChevronDown size={20} color="$primary" />}
          aria-haspopup="dialog"
          aria-expanded={filterOpen}
          onPress={() => {
            setDatePending(false);
            setDraftPreset(selectedPreset ?? 'custom');
            setFrom(range.from ? zonedDate(range.from, timeZone) : '');
            setUntil(range.until ? zonedDate(new Date(Date.parse(range.until) - 1).toISOString(), timeZone) : '');
            setFilterOpen(true);
          }}
        >
          {dateLabel}
        </Button>
      </XStack>
      {filterOpen && (
        <FilterDialog
          title={translateUi('Lọc thời gian')}
          closeLabel={translateUi('Đóng')}
          resetLabel={translateUi('Đặt lại')}
          applyLabel={translateUi('Áp dụng')}
          onClose={() => setFilterOpen(false)}
          onReset={() => {
            setDatePending(false);
            setDraftPreset('today');
            setFrom('');
            setUntil('');
          }}
          applyDisabled={datePending || (draftPreset === 'custom' && !customRange)}
          onApply={() => {
            const next = draftPreset === 'custom' ? customRange : activityPresetRange(draftPreset, timeZone);
            if (next) {
              setRange(next);
              setCursors([undefined]);
              setFilterOpen(false);
            }
          }}
        >
          <SelectField
            accessibilityLabel={translateUi('Khoảng thời gian')}
            value={draftPreset}
            options={[
              ...activityDatePresets.map((value) => ({ value, label: presetLabels[value] })),
              { value: 'custom', label: translateUi('Khoảng tùy chọn') },
            ]}
            onValueChange={(value) => {
              setDatePending(false);
              setDraftPreset(value);
            }}
          />
          {draftPreset === 'custom' && (
            <DateRangePicker
              label={translateUi('Khoảng tùy chọn')}
              placeholder={translateUi('Chọn ngày')}
              value={from && until ? { start: from, end: until } : null}
              previousMonthLabel={translateUi('Xem tháng trước')}
              nextMonthLabel={translateUi('Xem tháng sau')}
              onSelectionPendingChange={setDatePending}
              onValueChange={({ start, end }) => {
                setFrom(start);
                setUntil(end);
              }}
            />
          )}
        </FilterDialog>
      )}

      {canReadStaff && !embedded && (
        <YStack marginTop={7} gap={4} alignItems="flex-end">
          <select
            aria-label={translateUi('Nhân viên')}
            id="activity-person"
            value={selectedId ?? ''}
            onChange={(event) => {
              setSelectedId(event.target.value || undefined);
              setCursors([undefined]);
            }}
            style={{
              height: 28,
              width: '100%',
              maxWidth: 126,
              border: '1px solid var(--operationsBorderThemed)',
              borderRadius: 8,
              padding: '0 8px',
              background: applicationColorCss('surfaceWhiteThemed'),
              color: applicationColorCss('operationsTextThemed'),
              fontSize: 12,
            }}
          >
            {canReadActivity && <option value="">{translateUi('Tất cả nhân viên')}</option>}
            {selectedId && !person && <option value={selectedId}>{translateUi('Nhân viên đã chọn')}</option>}
            {staff.data
              ?.filter((item) => canReadActivity || item.id === selfAccess?.staffId)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          <Feedback
            pending={staff.isLoading}
            error={staff.error}
            loaded={!!staff.data}
            onRetry={() => void staff.refetch()}
          />
        </YStack>
      )}
      {person && !embedded && (
        <YStack
          marginRight={-2}
          marginTop={9}
          backgroundColor="$operationsInfoSurfaceThemed"
          borderRadius={8}
          paddingHorizontal={15}
          paddingVertical={12}
          gap={12}
        >
          <YStack minHeight={56} paddingLeft={67} gap={5}>
            <Text fontSize={20} lineHeight={24} fontWeight="700">
              {person.name}
            </Text>
            <Text variant="body" color="$operationsTextMutedThemed">
              {roleLabel ?? person.email}
            </Text>
          </YStack>
          <Feedback
            pending={selectedAccess.some((query) => query.isPending)}
            error={selectedAccess.find((query) => query.error)?.error}
            loaded={selectedAccess.every((query) => !query.isError || !!query.data)}
            onRetry={() => {
              for (const query of selectedAccess) void query.refetch();
            }}
          />
          <Feedback pending={summary.pending} error={summary.error} loaded={summary.loaded} onRetry={summary.retry} />
          {summary.available && (
            <XStack gap={8} alignItems="center">
              <XStack width={132} minWidth={0} gap={8} alignItems="center">
                <Clock size={20} color="$primary" />
                <YStack flex={1} minWidth={0} gap={2}>
                  <Text fontSize={16} lineHeight={20} fontWeight="700">
                    {summary.currentCount === 1 && summary.roomCodes.length === 1
                      ? `P.${summary.roomCodes[0]}`
                      : summary.currentCount}
                  </Text>
                  <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                    {translateUi('Công việc hiện tại')}
                  </Text>
                </YStack>
              </XStack>
              <YStack width={1} height={39} backgroundColor="$operationsBorderThemed" />
              <XStack flex={1} minWidth={0} gap={8} alignItems="center">
                <CheckCircle size={20} color="$primary" />
                <YStack flex={1} minWidth={0} gap={2}>
                  <Text fontSize={16} lineHeight={20} fontWeight="700">
                    {summary.completedCount}
                  </Text>
                  <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                    {translateUi('Đã hoàn thành')}
                  </Text>
                </YStack>
              </XStack>
            </XStack>
          )}
        </YStack>
      )}
      {!embedded && (
        <Text marginTop={20} marginBottom={12} variant="subtitle" fontWeight="700">
          {translateUi('Lịch sử hoạt động')}
        </Text>
      )}
      <Feedback
        pending={query.isPending}
        error={query.error}
        empty={query.isSuccess && !query.data.items.length}
        loaded={!!query.data}
        onRetry={() => void query.refetch()}
      />
      <Feedback
        pending={canReadRooms && historyRooms.some((room) => room.isLoading)}
        error={canReadRooms ? historyRooms.find((room) => room.error)?.error : null}
        loaded={historyRooms.every((room) => !room.isError || !!room.data)}
        onRetry={() => {
          if (canReadRooms) for (const room of historyRooms) if (room.isError) void room.refetch();
        }}
      />
      <YStack paddingHorizontal={3} marginTop={embedded ? 12 : 0}>
        {query.data?.items.map((item, index, items) => {
          const actor = staff.data?.find((member) => member.id === item.staffId);
          return (
            <XStack key={item.id} data-activity-id={item.id} gap={10} alignItems="stretch">
              <YStack width={36} flexShrink={0} paddingTop={10}>
                <Text fontSize={12} lineHeight={16} fontWeight="700">
                  {formatStayClock(item.occurredAt, timeZone)}
                </Text>
              </YStack>
              <YStack width={8} flexShrink={0} alignItems="center" aria-hidden={true}>
                <YStack
                  width={1}
                  height={14}
                  backgroundColor={index === 0 ? 'transparent' : '$operationsBorderThemed'}
                />
                <YStack
                  width={8}
                  height={8}
                  borderRadius={4}
                  backgroundColor={
                    item.action.endsWith('.assign') || item.action.endsWith('.assigned')
                      ? '$operationsOnlineTextThemed'
                      : '$operationsAction'
                  }
                />
                <YStack
                  width={1}
                  flex={1}
                  backgroundColor={index === items.length - 1 ? 'transparent' : '$operationsBorderThemed'}
                />
              </YStack>
              <XStack
                flex={1}
                minWidth={0}
                gap={12}
                paddingBottom={index === items.length - 1 ? 0 : 12}
                alignItems="flex-start"
              >
                <YStack
                  width={36}
                  height={36}
                  flexShrink={0}
                  borderRadius={8}
                  backgroundColor="$operationsSurfacePaleThemed"
                  alignItems="center"
                  justifyContent="center"
                >
                  <ActivityIcon item={item} />
                </YStack>
                <YStack flex={1} minWidth={0} gap={2}>
                  <Text fontSize={14} lineHeight={18} fontWeight="700">
                    {translateMessage(staffActivityLabel(item))}
                  </Text>
                  {actor && !selectedId && (
                    <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                      {actor.name}
                    </Text>
                  )}
                  <Text fontSize={11} lineHeight={16} color="$operationsTextMutedThemed">
                    {item.task
                      ? [
                          item.task.roomId && historyRoomCodes.has(item.task.roomId)
                            ? `P.${historyRoomCodes.get(item.task.roomId)}`
                            : null,
                          item.task.content,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : formatStayDay(item.occurredAt, timeZone)}
                  </Text>
                  {canReadTasks && item.task && onTask && (
                    <Button intent="link" alignSelf="flex-start" onPress={() => openTask(item.task!.id)}>
                      {translateUi('Xem công việc')}
                    </Button>
                  )}
                </YStack>
              </XStack>
            </XStack>
          );
        })}
      </YStack>
      {(cursors.length > 1 || Boolean(query.data?.nextCursor)) && (
        <YStack marginTop={12} alignSelf="flex-end">
          <SoftPagination
            previousLabel={translateUi('Trước')}
            nextLabel={translateUi('Sau')}
            previousDisabled={cursors.length === 1 || query.isFetching}
            nextDisabled={!query.data?.nextCursor || query.isFetching}
            onPrevious={() => setCursors((values) => values.slice(0, -1))}
            onNext={() => {
              if (query.data?.nextCursor) setCursors((values) => [...values, query.data.nextCursor!]);
            }}
          />
        </YStack>
      )}
      {visibleShift && !embedded && (
        <XStack
          marginTop={43}
          minHeight={63}
          paddingHorizontal={15}
          gap={10}
          backgroundColor="$operationsInfoSurfaceThemed"
          borderRadius={8}
          alignItems="center"
        >
          <Clock size={20} color="$primary" />
          <YStack flex={1} minWidth={0} gap={11}>
            <XStack gap={4} alignItems="center">
              <Text flex={1} minWidth={0} variant="body" fontWeight="700" color="$operationsActionThemed">
                {translateUi(
                  'Ca · {0} – {1}',
                  formatStayClock(visibleShift.startedAt, timeZone),
                  formatStayClock(visibleShift.expectedEndAt, timeZone),
                )}
              </Text>
              {canReadTasks && shiftProgress.data !== undefined && (
                <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                  {translateUi('{0}/{1} công việc', shiftProgress.data.completed, shiftProgress.data.total)}
                </Text>
              )}
            </XStack>
            <Feedback
              pending={shiftProgress.pending}
              error={shiftProgress.error}
              loaded={shiftProgress.loaded}
              onRetry={() => void shiftProgress.retry()}
            />
            {canReadTasks && shiftProgress.data !== undefined && (
              <XStack
                height={8}
                borderRadius={4}
                overflow="hidden"
                backgroundColor="$operationsBorderThemed"
                role="progressbar"
                aria-label={translateUi('Hoàn thành công việc nhận trong ca')}
                aria-valuemin={0}
                aria-valuemax={Math.max(1, shiftProgress.data.total)}
                aria-valuenow={shiftProgress.data.completed}
              >
                <YStack
                  height={8}
                  borderRadius={4}
                  backgroundColor="$operationsAction"
                  width={`${shiftProgress.data.total ? (shiftProgress.data.completed / shiftProgress.data.total) * 100 : 0}%`}
                />
              </XStack>
            )}
          </YStack>
        </XStack>
      )}
      {selectedId && !embedded && canReadActivity && canReadStaff && (
        <YStack marginTop={20} gap={8}>
          <Text fontSize={14} lineHeight={22} fontWeight="700">
            {translateUi('Hoạt động gần đây (nhân viên khác)')}
          </Text>
          <Feedback
            pending={recent.isPending}
            error={recent.error}
            empty={recent.isSuccess && !recent.data?.length}
            loaded={!!recent.data}
            onRetry={() => void recent.refetch()}
          />
          <YStack gap={1}>
            {recent.data?.map((item) => (
              <YStack key={item.id} minHeight={47} paddingHorizontal={16} justifyContent="center" gap={2}>
                <XStack gap={4} alignItems="center">
                  <Text flex={1} minWidth={0} fontSize={14} lineHeight={18} fontWeight="700">
                    {staff.data?.find((member) => member.id === item.staffId)?.name ?? translateUi('Nhân viên')}
                  </Text>
                  <Text width={38} fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                    {formatStayClock(item.occurredAt, timeZone)}
                  </Text>
                </XStack>
                <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                  {[translateMessage(staffActivityLabel(item)), item.task?.content].filter(Boolean).join(' · ')}
                </Text>
                <Button
                  intent="link"
                  alignSelf="flex-start"
                  onPress={() => {
                    setSelectedId(item.staffId);
                    setCursors([undefined]);
                  }}
                >
                  {translateUi('Xem hoạt động nhân viên')}
                </Button>
              </YStack>
            ))}
          </YStack>
        </YStack>
      )}
    </YStack>
  );
}
