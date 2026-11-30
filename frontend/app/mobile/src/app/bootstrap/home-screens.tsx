import type { ReactNode } from 'react';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import type { Notification } from '@repo/entities/notification';
import type { Identity } from '@repo/entities/session';
import type { CurrentWorkShiftView } from '@repo/entities/staff';
import { CashSummaryPage } from '../../pages/cash-summary';
import { HomePage } from '../../pages/home';
import { InventoryPage } from '../../pages/inventory';
import { NotificationsPage } from '../../pages/notifications';
import { EndShiftPage } from '../../pages/work-shift';
import { WorkShiftPanel } from '../../widgets/work-shift';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { useEndShift } from './use-end-shift';
import type { useNotifications } from './use-notifications';
import type { WorkspaceDependencies, WorkspaceText } from './workspace-context';
import type { WorkspaceRights } from './workspace-rights';
import type { Screen } from './workspace-screen';

/** Home with its shift control and back-office cards, the inbox, the cash and stock screens and ending a shift. */
export function HomeScreens({
  screen,
  runtime,
  dependencies,
  identity,
  access,
  rights,
  recipientId,
  unreadCount,
  notifications,
  onOpenNotification,
  updateBanner,
  today,
  foreground,
  duty,
  endShift,
  channelError,
  errorText,
  open,
  back,
}: {
  screen: Screen;
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  identity: Identity;
  access: MyAccess | undefined;
  rights: WorkspaceRights;
  recipientId: string | null;
  unreadCount: number;
  notifications: ReturnType<typeof useNotifications>;
  onOpenNotification: (notification: Notification) => Promise<void>;
  updateBanner: ReactNode;
  today: string | null;
  foreground: boolean;
  duty: CurrentWorkShiftView;
  endShift: ReturnType<typeof useEndShift>;
  channelError: string | null;
  errorText: WorkspaceText['errorText'];
  open: (next: Screen) => void;
  back: () => void;
}) {
  const { canReadCash, canReadDebts, canReadTasks, canMonitorProcess } = rights;
  return (
    <>
      {screen.name === 'notifications' && recipientId && (
        <NotificationsPage
          dependencies={dependencies}
          onOpen={onOpenNotification}
          streamError={notifications.error}
          pushUnavailable={notifications.pushUnavailable}
          onRetryPush={notifications.retry}
        />
      )}
      {screen.name === 'home' && (
        <HomePage
          updateBanner={updateBanner}
          canReadDashboard={hasPermission(access, 'reporting.dashboard.read')}
          canReadReports={hasPermission(access, 'reporting.report.read')}
          canReadRevenue={rights.canReadRevenue}
          today={today}
          foreground={foreground}
          compactStaffNavigation={rights.compactStaffNavigation}
          onNotifications={
            rights.compactStaffNavigation && recipientId ? () => open({ name: 'notifications' }) : undefined
          }
          unreadCount={unreadCount}
          shiftRemainingMs={duty.getRemainingMs}
          identity={identity}
          shift={duty.shift}
          shiftControl={
            identity.type === 'STAFF' ? (
              <WorkShiftPanel
                compact
                duty={duty}
                dependencies={{
                  ...dependencies,
                  getSessionScope: runtime.getSessionScope,
                  now: runtime.sessionStore.now,
                }}
                onEnd={() => {
                  endShift.reset();
                  open({ name: 'end-shift' });
                }}
              />
            ) : undefined
          }
          taskDependencies={dependencies}
          canReadRooms={rights.canReadRooms}
          onTask={(id) => open({ name: 'task', id })}
          channelError={rights.canReadChannels ? channelError : null}
          onProcesses={canMonitorProcess ? () => open({ name: 'process-maps' }) : undefined}
          onProcess={
            canMonitorProcess ? (process) => open({ name: 'process-map', processId: process.processId }) : undefined
          }
          onActiveTasks={canReadTasks ? () => open({ name: 'tasks', tab: 'active' }) : undefined}
          onHistory={canReadTasks ? () => open({ name: 'history' }) : undefined}
          cashSummary={
            (canReadCash || canReadDebts) && today
              ? {
                  canReadCash,
                  canReadDebts,
                  onOpen: () => open({ name: 'cash-summary', tab: 'cash' }),
                  onOpenDebts: () => open({ name: 'cash-summary', tab: 'debts' }),
                }
              : undefined
          }
          onInventory={rights.canReadStock ? () => open({ name: 'inventory' }) : undefined}
        />
      )}
      {screen.name === 'cash-summary' && today && (
        <CashSummaryPage
          key={screen.tab ?? 'cash'}
          dependencies={dependencies}
          today={today}
          canReadCash={canReadCash}
          canReadDebts={canReadDebts}
          initialTab={screen.tab}
        />
      )}
      {screen.name === 'inventory' && rights.canReadStock && (
        <InventoryPage
          dependencies={dependencies}
          canReadDocuments={hasPermission(access, 'inventory.document.read')}
        />
      )}
      {screen.name === 'end-shift' && (
        <EndShiftPage
          shift={duty.shift}
          getRemainingMs={duty.getRemainingMs}
          busy={endShift.isPending}
          error={endShift.isError ? errorText(endShift.error) : null}
          onConfirm={() => endShift.mutate()}
          onBack={back}
        />
      )}
    </>
  );
}
