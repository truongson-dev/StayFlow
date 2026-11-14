import { ListLayout } from '@di/ui/list-layout.native';
import { Pagination, usePagination } from '@di/ui/pager.native';
import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueries, useQuery } from '@tanstack/react-query';
import {
  OnboardingAnchor,
  ToastNotice,
  Button,
  SearchFilterBar,
  InteractionRow,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  Check,
  RefreshCw,
  type TabItem,
} from '@di/ui';
import { MobileSubHeader } from '../../../shared/mobile-ui';
import { MobileDialog as ContentDialog } from '../../../shared/ui';
import { floorFeedQueryOptions, roomQueryOptions, type Room } from '@repo/entities/property';
import { taskCollectionQueryOptions, isStaffTaskInProgress, isTaskTerminal, type Task } from '@repo/entities/task';
import { claimTaskMutationOptions, type ClaimTaskDependencies } from '@repo/features/claim-task';
import { formatBusinessDate, formatBusinessDayHeader } from '@repo/shared/lib';
import { TaskCard } from '../../../widgets/task-card';
import { developmentPreviewEnabled, developmentTasks, markText, useMobileText } from '../../../shared/lib';
import { isTaskRoomMatchPending, matchesTaskSearch, needsTaskRooms } from '../lib/task-search';
import { isWaitingTask } from '../lib/task-visibility';
import { MobileListTabs } from '../../../widgets/mobile-list-tabs';
import { TaskHistoryDatePicker } from './task-history-date-picker';
import { TaskListEmptyCard } from './task-list-empty-card';

type TaskTab = 'waiting' | 'active' | 'completed';

export function TasksPage({
  dependencies,
  staffId,
  initialTab = 'waiting',
  history = false,
  canReadRooms,
  canReadFloors,
  canClaim,
  onOpen,
}: {
  dependencies: ClaimTaskDependencies;
  staffId: string;
  history?: boolean;
  initialTab?: 'waiting' | 'active';
  canReadRooms: boolean;
  canReadFloors: boolean;
  canClaim: (task: Task) => boolean;
  onOpen: (id: string) => void;
}) {
  const { t, errorText, dateLocale, hotelDay } = useMobileText();
  const [tab, setTab] = useState<TaskTab>(initialTab);
  const completedTab = !history && tab === 'completed';
  const dated = history || tab === 'completed';
  // History days are the hotel's calendar days, like the shift and the night audit.
  const today = hotelDay(Date.now());
  const [historyDay, setHistoryDay] = useState(today);
  const [search, setSearch] = useState('');
  const [showFloors, setShowFloors] = useState(false);
  const [floorId, setFloorId] = useState<string | null>(null);
  const claim = useMutation(claimTaskMutationOptions(dependencies));
  const { client, sessionScope, accommodationId } = dependencies;
  const query = useQuery(taskCollectionQueryOptions(dependencies));
  const floorQuery = useInfiniteQuery({
    ...floorFeedQueryOptions(client, sessionScope, accommodationId, history),
    enabled: canReadRooms && canReadFloors && showFloors,
  });
  const liveTasks = query.isPlaceholderData ? undefined : query.data;
  const usingPreview = developmentPreviewEnabled && !query.isPending && (!liveTasks || liveTasks.length === 0);
  const allTasks = usingPreview
    ? developmentTasks(dependencies.accommodationId, new Date(), staffId)
    : (liveTasks ?? []);
  const roomIds = useMemo(
    () => [...new Set(allTasks.flatMap((task) => (task.roomId ? [task.roomId] : [])))],
    [allTasks],
  );
  const selectedFloor = floorId && canReadFloors && canReadRooms ? floorId : null;
  // The dated lists hide the search and floor filter, so a value left from another tab never holds them back.
  const needsRooms = !dated && needsTaskRooms(search, selectedFloor, canReadRooms);
  const rooms = useQueries({
    queries: roomIds.map((id) => ({
      ...roomQueryOptions(client, sessionScope, accommodationId, id),
      // The floor filter and a search by room both need the room the card shows; the cards share this cache.
      enabled: needsRooms,
    })),
  });
  // B92: the result is unknown until those rooms load, so it is not counted or listed yet.
  const roomsPending = isTaskRoomMatchPending(needsRooms, rooms);
  const roomMap = useMemo(() => {
    const map = new Map<string, Room>();
    for (const room of rooms) {
      if (room.data) map.set(room.data.id, room.data);
    }
    return map;
  }, [rooms]);
  const roomOf = (task: Task) => (task.roomId ? roomMap.get(task.roomId) : undefined);
  const completedOn = (task: Task) =>
    task.status === 'completed' && task.ownerStaffId === staffId && hotelDay(task.updatedAt) === historyDay;
  const tasks = useMemo(
    () =>
      allTasks.filter((task) => {
        if (completedTab) return completedOn(task);
        const ended = isTaskTerminal(task);
        return (
          (history
            ? ended && task.ownerStaffId === staffId
            : tab === 'active'
              ? isStaffTaskInProgress(task, staffId)
              : isWaitingTask(task, canClaim)) &&
          (!history || hotelDay(task.updatedAt) === historyDay) &&
          (!selectedFloor || roomOf(task)?.floorId === selectedFloor) &&
          matchesTaskSearch(task, roomOf(task), search)
        );
      }),
    [allTasks, completedTab, staffId, hotelDay, historyDay, history, tab, canClaim, selectedFloor, roomMap, search],
  );
  const paging = usePagination(tasks, 20, `${tab}:${historyDay}:${history}`);
  const waitingCount = useMemo(
    () =>
      query.isSuccess || usingPreview ? allTasks.filter((task) => isWaitingTask(task, canClaim)).length : undefined,
    [query.isSuccess, usingPreview, allTasks, canClaim],
  );
  const activeCount = useMemo(
    () =>
      query.isSuccess || usingPreview
        ? allTasks.filter((task) => isStaffTaskInProgress(task, staffId)).length
        : undefined,
    [query.isSuccess, usingPreview, allTasks, staffId],
  );
  const completedCount = useMemo(
    () => (query.isSuccess || usingPreview ? allTasks.filter(completedOn).length : undefined),
    [query.isSuccess, usingPreview, allTasks, completedOn],
  );
  const tabItems: TabItem[] = useMemo(
    () => [
      {
        value: 'waiting',
        short: t('Chờ nhận'),
        count: waitingCount,
        label: waitingCount === undefined ? t('Chờ nhận') : t('Chờ nhận ({0})', waitingCount),
      },
      {
        value: 'active',
        // One word per state: a claimed task reads "Đang xử lý", as `taskStatusLabels` on every card.
        short: t('Đang xử lý'),
        count: activeCount,
        label: activeCount === undefined ? t('Đang xử lý') : t('Đang xử lý ({0})', activeCount),
      },
      {
        value: 'completed',
        short: t('Hoàn thành'),
        count: completedCount,
        label: completedCount === undefined ? t('Đã hoàn thành') : t('Đã hoàn thành ({0})', completedCount),
      },
    ],
    [t, waitingCount, activeCount, completedCount],
  );
  // Keep translation key active for catalog parity
  void markText('Đang hiển thị công việc');
  return (
    <Stack flex={1} minHeight={0} backgroundColor="$surfaceWhiteThemed">
      {!history && (
        <OnboardingAnchor id="mobile:task-list">
          <Stack flexShrink={0} backgroundColor="$primary">
            <Stack paddingHorizontal="$lg" paddingTop={6}>
              <MobileSubHeader
                presentation="primary"
                title={t('Công việc')}
                headingLevel={1}
                titleFontWeight="bold"
                titleFontSize={20}
                titleLineHeight={26}
                action={
                  <Button
                    intent="ghost"
                    flexShrink={0}
                    height={36}
                    minHeight={36}
                    gap={6}
                    fontSize={14}
                    color="$surfaceWhite"
                    disabled={query.isFetching}
                    accessibilityLabel={t('Làm mới công việc')}
                    onPress={() => void query.refetch()}
                  >
                    <RefreshCw size={16} color="$surfaceWhite" />
                    <Text fontSize={14} lineHeight={20} color="$surfaceWhite">
                      {t('Làm mới')}
                    </Text>
                  </Button>
                }
              />
            </Stack>
            <MobileListTabs
              label={t('Công việc')}
              value={tab}
              appearance="liquid"
              onPrimary
              onChange={(value) => setTab(value as TaskTab)}
              items={tabItems}
            />
          </Stack>
        </OnboardingAnchor>
      )}
      <ListLayout
        resetKey={`${tab}:${historyDay}:${search}:${floorId}:${paging.page}`}
        toolbar={
          <Stack paddingTop={8} gap={4}>
            {dated && (
              <TaskHistoryDatePicker
                label={history ? t('Ngày lịch sử') : t('Ngày hoàn thành')}
                value={historyDay}
                max={today}
                locale={dateLocale}
                // A hotel day reads as the date itself: "Hôm nay, 05/10/2026" or "T7 04/10/2026" (R5-10).
                formatDate={(day) =>
                  day === today
                    ? t('Hôm nay, {0}', formatBusinessDate(day, dateLocale))
                    : formatBusinessDayHeader(day, dateLocale, true)
                }
                onValueChange={setHistoryDay}
                trailing={
                  <>
                    {query.isSuccess && (
                      <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                        {t('{0} công việc', tasks.length)}
                      </Text>
                    )}
                    <Button
                      intent="ghost"
                      iconOnly
                      aria-label={t('Làm mới')}
                      disabled={query.isFetching}
                      onPress={() => {
                        void query.refetch();
                      }}
                    >
                      <RefreshCw size={18} color="$actionTextThemed" />
                    </Button>
                  </>
                }
              />
            )}
            {!dated && (
              <Stack gap={4}>
                <SearchFilterBar
                  appearance="quiet"
                  value={search}
                  onChange={setSearch}
                  searchLabel={canReadRooms ? t('Tìm theo nội dung hoặc số phòng') : t('Tìm theo nội dung yêu cầu')}
                  clearLabel={t('Xóa tìm kiếm')}
                  filterActionLabel={t('Lọc theo tầng')}
                  filterCount={Number(Boolean(selectedFloor))}
                  filterOpen={showFloors}
                  onFilter={canReadRooms && canReadFloors ? () => setShowFloors(true) : undefined}
                />
                {Boolean(search.trim() || selectedFloor) && query.isSuccess && !roomsPending && (
                  <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed">
                    {t('{0} kết quả', tasks.length)}
                  </Text>
                )}
              </Stack>
            )}
          </Stack>
        }
      >
        {showFloors && canReadRooms && canReadFloors && (
          <ContentDialog title={t('Lọc theo tầng')} onClose={() => setShowFloors(false)}>
            {floorQuery.isPending && <LoadingSkeleton />}
            {floorQuery.isError && (
              <ToastNotice
                tone="error"
                eventKey={floorQuery.error}
                action={{ label: t('Tải lại tầng'), onPress: () => void floorQuery.refetch() }}
              >
                {errorText(floorQuery.error)}
              </ToastNotice>
            )}
            {floorQuery.isError && !floorQuery.data && (
              <LoadFailedState message={t('Chưa tải được danh sách tầng.')} onRetry={() => void floorQuery.refetch()} />
            )}
            <Stack gap={6} accessibilityRole="radiogroup" accessibilityLabel={t('Lọc theo tầng')}>
              {[
                { id: null, name: t('Tất cả tầng') },
                ...(floorQuery.data?.pages.flatMap((page) => page.items) ?? []),
              ].map((floor) => {
                const selected = floor.id === selectedFloor;
                return (
                  <InteractionRow
                    key={floor.id ?? 'all'}
                    intent={selected ? 'secondary' : 'ghost'}
                    minHeight={48}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => {
                      setFloorId(floor.id);
                      setShowFloors(false);
                    }}
                  >
                    <Text flex={1} minWidth={0} textAlign="left" fontWeight={selected ? '600' : '400'}>
                      {floor.name}
                    </Text>
                    <Stack
                      width={22}
                      height={22}
                      flexShrink={0}
                      borderRadius={11}
                      borderWidth={selected ? 0 : 1}
                      borderColor="$operationsBorderThemed"
                      backgroundColor={selected ? '$primary' : 'transparent'}
                      alignItems="center"
                      justifyContent="center"
                    >
                      {selected && <Check size={14} color="white" />}
                    </Stack>
                  </InteractionRow>
                );
              })}
            </Stack>
            {floorQuery.hasNextPage && (
              <Button intent="ghost" disabled={floorQuery.isFetching} onPress={() => void floorQuery.fetchNextPage()}>
                {t('Tải thêm tầng')}
              </Button>
            )}
          </ContentDialog>
        )}
        {roomsPending && !query.isPending && (
          <LoadingSkeleton
            accessibilityLabel={selectedFloor ? t('Đang đối chiếu tầng của phòng') : t('Đang tìm theo số phòng')}
          />
        )}
        {selectedFloor && rooms.some((room) => room.isError) && (
          <ToastNotice
            tone="error"
            action={{
              label: t('Tải lại phòng'),
              onPress: () => {
                for (const room of rooms) if (room.isError) void room.refetch();
              },
            }}
            eventKey={rooms.find((room) => room.isError)?.error}
          >
            {t('Một số phòng chưa tải được, kết quả lọc tầng chưa đầy đủ.')}
          </ToastNotice>
        )}
        {query.isPending && <LoadingSkeleton accessibilityLabel={t('Đang tải công việc')} />}
        {query.isError && (
          <ToastNotice tone="error" eventKey={query.error}>
            {t('Không tải được công việc. Vui lòng thử làm mới.')}
          </ToastNotice>
        )}
        {query.isError && !query.data && (
          <LoadFailedState message={t('Chưa tải được công việc.')} onRetry={() => void query.refetch()} />
        )}
        {claim.isError && (
          <ToastNotice tone="error" eventKey={claim.error}>
            {errorText(claim.error)}
          </ToastNotice>
        )}
        {!roomsPending && !query.isPending && !query.isError && tasks.length === 0 && (
          <TaskListEmptyCard
            view={history ? 'history' : completedTab ? 'completed' : tab}
            search={dated ? '' : search}
            floorFiltered={!dated && Boolean(selectedFloor)}
            waitingCount={waitingCount}
            isToday={historyDay === today}
          />
        )}
        {!roomsPending &&
          (dated ? paging.rows : tasks).map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              history={history || completedTab}
              roomContext={
                canReadRooms
                  ? {
                      ...dependencies,
                      canReadFloors,
                    }
                  : undefined
              }
              onOpen={() => onOpen(task.id)}
              action={
                canClaim(task) ? (
                  <Button
                    disabled={claim.isPending}
                    onPress={() => {
                      claim.mutate(task.id, { onSuccess: () => onOpen(task.id) });
                    }}
                  >
                    {claim.isPending && claim.variables === task.id ? t('Đang nhận…') : t('Nhận việc')}
                  </Button>
                ) : undefined
              }
            />
          ))}
        {dated && !query.isPending && !query.isError && (
          <Stack paddingBottom={48}>
            <Pagination page={paging.page} size={paging.size} total={paging.total} onPage={paging.setPage} />
          </Stack>
        )}
      </ListLayout>
    </Stack>
  );
}
