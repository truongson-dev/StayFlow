import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  Bell,
  Card,
  Brush,
  Settings,
  ContentActionCard,
  ChevronRight,
  History,
  ListChecks,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  XStack,
  useApplicationColor,
} from '../../../shared/mobile-ui';
import type { Identity } from '@repo/entities/session';
import type { WorkShift } from '@repo/entities/staff';
import {
  taskCollectionQueryOptions,
  isStaffTaskInProgress,
  isTaskTerminal,
  taskCategoryLabels,
  type Task,
} from '@repo/entities/task';
import type { ClaimTaskDependencies } from '@repo/features/claim-task';
import { ManagementDashboard } from '../../../widgets/management-dashboard';
import { StaffGreeting } from '../../../widgets/staff-greeting';
import { HomeProcesses } from '../../../widgets/process-overview';
import type { ProcessSummary } from '@repo/entities/process-map';
import { TaskCard } from '../../../widgets/task-card';
import { HomeManagementSummary } from '../../../widgets/home-back-office';
import {
  developmentPreviewEnabled,
  developmentTasks,
  mobileDarkCardFrame,
  useMobileIconFrame,
  useMobileText,
} from '../../../shared/lib';

function CurrentTasks({
  dependencies,
  staffId,
  canReadRooms,
  onOpen,
}: {
  dependencies: ClaimTaskDependencies;
  staffId: string;
  canReadRooms: boolean;
  onOpen: (id: string) => void;
}) {
  const { t } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  const query = useQuery(taskCollectionQueryOptions(dependencies));
  const liveTasks = query.isPlaceholderData ? undefined : query.data;
  const usingPreview = developmentPreviewEnabled && !query.isPending && (!liveTasks || liveTasks.length === 0);
  const tasks = usingPreview ? developmentTasks(dependencies.accommodationId, new Date(), staffId) : (liveTasks ?? []);
  const active = tasks.filter((task) => isStaffTaskInProgress(task, staffId)).slice(0, 2);
  return (
    <Stack gap={10}>
      {query.isPending && <LoadingSkeleton />}
      {query.isError && (
        <ToastNotice eventKey={query.error}>{t('Chưa tải được công việc. Mở danh sách để thử lại.')}</ToastNotice>
      )}
      {query.isError && !query.data && (
        <LoadFailedState message={t('Chưa tải được công việc.')} onRetry={() => void query.refetch()} />
      )}
      {active.map((task) => (
        <TaskCard
          key={task.id}
          compact
          task={task}
          roomContext={canReadRooms ? dependencies : undefined}
          onOpen={() => onOpen(task.id)}
        />
      ))}
      {query.isSuccess && active.length === 0 && (
        <Card
          role="status"
          paddingVertical={28}
          paddingHorizontal={24}
          gap={6}
          alignItems="center"
          borderRadius={16}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          backgroundColor="$surfaceWhiteThemed"
          shadowColor="$shadowColor"
          shadowOpacity={0.7}
          shadowOffset={{ width: 0, height: 3 }}
          shadowRadius={8}
          elevation={3}
          overflow="visible"
          $theme-dark={mobileDarkCardFrame}
        >
          <Stack
            aria-hidden
            width={36}
            height={36}
            borderRadius={18}
            backgroundColor="$mobileIconSurface"
            alignItems="center"
            justifyContent="center"
            $theme-dark={darkFrame}
          >
            <ListChecks size={20} color="$actionTextThemed" />
          </Stack>
          <Text fontSize={14} lineHeight={20} fontWeight="400" color="$mobileTextSecondary" textAlign="center">
            {t('Bạn chưa có công việc đang xử lý.')}
          </Text>
        </Card>
      )}
    </Stack>
  );
}

/** Counts reflect the categories returned by Task; they do not invent department ownership or SLA scores. */
function ManagementTaskGroups({
  dependencies,
  canReadRooms,
  foreground,
  onOpen,
}: {
  dependencies: ClaimTaskDependencies;
  canReadRooms: boolean;
  foreground: boolean;
  onOpen: (id: string) => void;
}) {
  const { t, message } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  const [expanded, setExpanded] = useState<Task['category'] | null>(null);
  const query = useQuery({ ...taskCollectionQueryOptions(dependencies), enabled: foreground });
  const liveTasks = query.isPlaceholderData ? undefined : query.data;
  const usingPreview = developmentPreviewEnabled && !query.isPending && (!liveTasks || liveTasks.length === 0);
  const tasks = usingPreview ? developmentTasks(dependencies.accommodationId) : (liveTasks ?? []);
  const active = tasks.filter((task) => !isTaskTerminal(task));
  const groups = Object.entries(taskCategoryLabels)
    .map(([key, label]) => ({
      key: key as Task['category'],
      label: message(label),
      tasks: active.filter((task) => task.category === key),
    }))
    .filter((group) => group.tasks.length > 0)
    .sort((a, b) => b.tasks.length - a.tasks.length);
  const max = Math.max(1, ...groups.map((group) => group.tasks.length));
  return (
    <Card
      backgroundColor="$surfaceWhiteThemed"
      borderRadius={16}
      borderWidth={0}
      padding={12}
      gap={8}
      shadowColor="$shadowColor"
      shadowOpacity={0.7}
      shadowOffset={{ width: 0, height: 3 }}
      shadowRadius={8}
      elevation={3}
      overflow="visible"
      $theme-dark={mobileDarkCardFrame}
    >
      <XStack alignItems="center" gap={8}>
        <Text flex={1} fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
          {t('Cần điều phối')}
        </Text>
        <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
          {t('{0} việc đang mở', active.length)}
        </Text>
      </XStack>
      {query.isPending && !usingPreview && <LoadingSkeleton rows={2} />}
      {query.isError && !tasks.length && (
        <LoadFailedState message={t('Chưa tải được công việc.')} onRetry={() => void query.refetch()} />
      )}
      {(query.isSuccess || usingPreview) && !active.length && (
        <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
          {t('Không có công việc đang mở.')}
        </Text>
      )}
      {groups.map((group) => (
        <Stack key={group.key} gap={4}>
          <ContentActionCard
            appearance="plain"
            accessibilityLabel={t('{0}: {1} việc đang mở', group.label, group.tasks.length)}
            onPress={() => setExpanded(expanded === group.key ? null : group.key)}
          >
            <XStack flex={1} gap={10} alignItems="center">
              <Stack
                width={34}
                height={34}
                borderRadius={8}
                backgroundColor="$mobileSurfaceSubtle"
                alignItems="center"
                justifyContent="center"
                $theme-dark={darkFrame}
              >
                {group.key === 'house-keeping' ? (
                  <Brush size={19} color="$actionTextThemed" />
                ) : group.key === 'maintenance' ? (
                  <Settings size={19} color="$actionTextThemed" />
                ) : (
                  <ListChecks size={19} color="$actionTextThemed" />
                )}
              </Stack>
              <Stack flex={1} minWidth={0} gap={7}>
                <XStack justifyContent="space-between" gap={8}>
                  <Text fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                    {group.label}
                  </Text>
                  <Text fontSize={14} lineHeight={19} fontWeight="700" color="$mobileTextPrimary">
                    {group.tasks.length}
                  </Text>
                </XStack>
                <XStack height={4} borderRadius={2} backgroundColor="$mobileBorderMuted" overflow="hidden" aria-hidden>
                  <Stack width={`${(group.tasks.length / max) * 100}%`} backgroundColor="$primary" />
                </XStack>
              </Stack>
              <Stack rotate={expanded === group.key ? '90deg' : '0deg'}>
                <ChevronRight size={16} color="$mobileTextSecondary" />
              </Stack>
            </XStack>
          </ContentActionCard>
          {expanded === group.key &&
            group.tasks.map((task) => (
              <TaskCard
                key={task.id}
                compact
                summary
                task={task}
                roomContext={canReadRooms ? dependencies : undefined}
                onOpen={() => onOpen(task.id)}
              />
            ))}
        </Stack>
      ))}
    </Card>
  );
}

/** Flex wrapping follows the available content width, including iPad split view. */
function HomeSection({ children }: { children: ReactNode }) {
  return (
    <Stack flexBasis={320} flexGrow={1} flexShrink={1} minWidth={0} gap={12}>
      {children}
    </Stack>
  );
}

function HomeNotificationButton({ unreadCount, onPress }: { unreadCount: number; onPress: () => void }) {
  const { t } = useMobileText();
  return (
    <Button
      intent="ghost"
      compactIcon
      position="relative"
      width={44}
      height={44}
      minWidth={44}
      minHeight={44}
      borderRadius={22}
      borderWidth={0}
      backgroundColor="$surfaceWhiteThemed"
      hoverStyle={{ backgroundColor: '$surfaceWhiteThemed', opacity: 0.9 }}
      pressStyle={{ backgroundColor: '$surfaceWhiteThemed', opacity: 0.8, scale: 0.97 }}
      overflow="visible"
      aria-label={t('Thông báo, {0} chưa đọc', unreadCount)}
      onPress={onPress}
    >
      <Bell size={22} strokeWidth={2.2} color="$actionTextThemed" />
      {unreadCount > 0 && (
        <Stack
          position="absolute"
          top={-3}
          right={-3}
          width={unreadCount > 9 ? undefined : 18}
          minWidth={18}
          height={18}
          paddingHorizontal={unreadCount > 9 ? 4 : 0}
          borderRadius={999}
          backgroundColor="$feedCount"
          alignItems="center"
          justifyContent="center"
          pointerEvents="none"
        >
          <Text fontSize={9} lineHeight={11} fontWeight="700" color="$surfaceWhite" textAlign="center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </Text>
        </Stack>
      )}
    </Button>
  );
}

export function HomePage({
  identity,
  shiftControl,
  updateBanner,
  foreground,
  onActiveTasks,
  onHistory,
  taskDependencies,
  canReadRooms,
  onTask,
  onProcesses,
  onProcess,
  channelError,
  cashSummary,
  onInventory,
  canReadDashboard = false,
  canReadReports = false,
  canReadRevenue = false,
  compactStaffNavigation = false,
  onNotifications,
  unreadCount = 0,
  today,
}: {
  identity: Identity;
  canReadDashboard?: boolean;
  canReadReports?: boolean;
  /** Revenue is read for a native StayFlow hotel only; an external-PMS hotel keeps no money here. */
  canReadRevenue?: boolean;
  /** Focused staff roles open the inbox from the home header instead of a fourth bottom tab. */
  compactStaffNavigation?: boolean;
  onNotifications?: () => void;
  unreadCount?: number;
  today?: string | null;
  shiftControl?: ReactNode;
  /** The slim "Có bản mới" bar, under the greeting. */
  updateBanner?: ReactNode;
  shift: WorkShift | null;
  shiftRemainingMs: () => number;
  foreground: boolean;
  onActiveTasks?: () => void;
  onHistory?: () => void;
  taskDependencies: ClaimTaskDependencies;
  canReadRooms: boolean;
  onTask: (id: string) => void;
  onProcesses?: () => void;
  onProcess?: (process: ProcessSummary) => void;
  channelError?: string | null;
  /** Present when the viewer reads the cash book or debts; the card reads its accounting date from Finance. */
  cashSummary?: { canReadCash: boolean; canReadDebts: boolean; onOpen: () => void; onOpenDebts: () => void };
  /** Present when the viewer reads inventory items. */
  onInventory?: () => void;
}) {
  const { t, formatDate, formatClock, hotelDay } = useMobileText();
  const headerStart = useApplicationColor('operationsActionPressed');
  const headerAccent = useApplicationColor('mobileActionLink');
  const pageBackground = useApplicationColor('operationsSurfaceSubtleThemed');
  const [{ now }, setClock] = useState(() => ({ now: Date.now() }));
  useEffect(() => {
    if (!foreground) return;
    const tick = () => setClock({ now: Date.now() });
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [foreground]);
  const management = identity.type === 'OWNER' || identity.roleCodes.includes('manager');
  const storekeeper = !management && identity.roleCodes.includes('storekeeper');
  if (management && today) {
    return (
      <>
        {channelError && <ToastNotice tone="error">{channelError}</ToastNotice>}
        <ManagementDashboard
          dependencies={taskDependencies}
          owner={identity.type === 'OWNER'}
          ownerHeader={
            identity.type === 'OWNER' ? <StaffGreeting identity={identity} prominent onPrimary /> : undefined
          }
          canReadDashboard={canReadDashboard}
          canReadReports={canReadReports}
          canReadRevenue={canReadRevenue}
          today={hotelDay(now)}
          foreground={foreground}
          shiftControl={identity.type !== 'OWNER' ? shiftControl : undefined}
          updateBanner={updateBanner}
          tasks={
            identity.type !== 'OWNER' && onActiveTasks ? (
              <ManagementTaskGroups
                dependencies={taskDependencies}
                canReadRooms={canReadRooms}
                foreground={foreground}
                onOpen={onTask}
              />
            ) : undefined
          }
          finance={
            <HomeManagementSummary
              dependencies={taskDependencies}
              owner={identity.type === 'OWNER'}
              cashSummary={cashSummary}
              onInventory={onInventory}
              today={today ?? undefined}
            />
          }
        />
      </>
    );
  }
  return (
    <Stack
      flexGrow={1}
      padding={14}
      paddingHorizontal="$lg"
      paddingTop={12}
      gap={12}
      style={{
        experimental_backgroundImage: `linear-gradient(180deg, ${headerStart} 0px, ${headerAccent} 120px, ${pageBackground} 340px)`,
      }}
    >
      <Stack paddingBottom={4}>
        <StaffGreeting
          identity={identity}
          onPrimary
          trailing={
            compactStaffNavigation && onNotifications ? (
              <HomeNotificationButton unreadCount={unreadCount} onPress={onNotifications} />
            ) : (
              <Stack gap={3} alignItems="flex-end">
                <Text
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="400"
                  color="$surfaceWhite"
                  opacity={0.85}
                  numberOfLines={1}
                >
                  {formatDate(now)}
                </Text>
                <Text fontSize={15} lineHeight={20} fontWeight="500" color="$surfaceWhite" numberOfLines={1}>
                  {formatClock(now)}
                </Text>
              </Stack>
            )
          }
        />
      </Stack>
      {updateBanner}
      {shiftControl}
      {channelError && <ToastNotice tone="error">{channelError}</ToastNotice>}
      <XStack flexWrap="wrap" alignItems="flex-start" gap={12} rowGap={8}>
        {(cashSummary || onInventory) && (
          <HomeSection>
            <HomeManagementSummary
              dependencies={taskDependencies}
              owner={false}
              showPayables
              attentionOnPrimary={storekeeper}
              cashSummary={cashSummary}
              onInventory={onInventory}
              today={today ?? undefined}
            />
          </HomeSection>
        )}
        {onProcesses && onProcess && (
          <HomeSection>
            <HomeProcesses
              foreground={foreground}
              dependencies={taskDependencies}
              onOpen={onProcess}
              onAll={onProcesses}
            />
          </HomeSection>
        )}
        {onActiveTasks && (
          <HomeSection>
            <Stack gap={8}>
              <XStack alignItems="center" gap={8} flexWrap="wrap">
                <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary" flexGrow={1}>
                  {t('Công việc')}
                </Text>
                <Button intent="ghost" aria-label={t('Xem tất cả công việc')} onPress={onActiveTasks}>
                  {t('Xem tất cả')}
                </Button>
              </XStack>
              <CurrentTasks
                dependencies={taskDependencies}
                staffId={identity.id}
                canReadRooms={canReadRooms}
                onOpen={onTask}
              />
              {onHistory && (
                <Button intent="ghost" alignSelf="center" gap={6} onPress={onHistory}>
                  <History size={16} color="$actionTextThemed" />
                  {t('Lịch sử công việc')}
                  <ChevronRight size={14} color="$actionTextThemed" />
                </Button>
              )}
            </Stack>
          </HomeSection>
        )}
      </XStack>
    </Stack>
  );
}
