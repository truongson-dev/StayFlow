import type { Dispatch, SetStateAction } from 'react';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { EmptyState, YStack } from '@di/ui';
import type { Notification } from '@repo/entities/notification';
import type { useCurrentWorkShift } from '@repo/entities/staff';
import { translateUi } from '@/shared/lib';
import { NotificationsPage } from '@/pages/notifications';
import { ChannelPage } from '@/pages/channels';
import { DispatchPage, CheckoutRequests, type DispatchViewState } from '@/pages/dispatch';
import { StaffPage, type StaffViewState } from '@/pages/staff';
import { CreateTaskPage } from '@/pages/create-task';
import { TaskDetailPage } from '@/pages/task-detail';
import { CheckoutProgressPage } from '@/pages/checkout-progress';
import { CashShiftPage } from '@/pages/cash-shift';
import { QueryFeedback } from '@/widgets/operation-feedback';
import type { notificationRoute } from './notification-navigation';
import type { OperationsScreen, ScreenContext } from './operations-screen';
import type { Route } from './operations-route';

export interface WorkScreenContext extends ScreenContext {
  duty: ReturnType<typeof useCurrentWorkShift>;
  notificationsReady: boolean;
  openNotification: (notification: Notification, access: Parameters<typeof notificationRoute>[1]) => void;
  dispatchView: DispatchViewState;
  setDispatchView: Dispatch<SetStateAction<DispatchViewState>>;
  staffView: StaffViewState;
  setStaffView: Dispatch<SetStateAction<StaffViewState>>;
}

/** Desk work: the inbox and channels, tasks and their dispatch, checkout progress, staff and the cash shift. */
export function workScreen(route: Route, context: WorkScreenContext): OperationsScreen | null {
  const { dependencies: d, identity, access, allowed, isStaff, timeZone, popupActive, push, navigate } = context;
  const { setRoutes, setNavigation, reportTitle, reportBack, openChannelStream, duty } = context;
  const { canBooking, canNativeCheckout, canNativePending, canCheckOut, canCreateTask } = context.abilities;
  const { canReadShift, canManageShift } = context.abilities;
  const openCashShift = canManageShift ? () => push({ name: 'cash-shift' }) : undefined;
  switch (route.name) {
    case 'notifications':
      if (isStaff && !context.notificationsReady)
        return {
          title: translateUi('Thông báo'),
          tab: null,
          page:
            duty.isPending || duty.isError ? (
              <QueryFeedback pending={duty.isPending} error={duty.error} onRetry={() => void duty.refetch()} />
            ) : (
              <EmptyState
                illustration={<OperationsEmptyIllustration kind="off-duty" />}
                title={translateUi('Nghỉ ngơi một chút nhé')}
                message={translateUi(
                  'Thông báo tạm nghỉ khi bạn ngoài ca. Vào ca từ biểu tượng đồng hồ trên thanh điều hướng để nhận thông báo.',
                )}
              />
            ),
        };
      return {
        title: translateUi('Thông báo'),
        tab: null,
        page: isStaff && (
          <NotificationsPage
            key={`${d.sessionScope}:${d.accommodationId}`}
            dependencies={d}
            onOpen={(notification) =>
              context.openNotification(notification, {
                task: allowed('task.task.read'),
                channel: allowed('communication.channel.read'),
                checkout: canBooking,
                nativeCheckout: canNativeCheckout,
              })
            }
          />
        ),
      };
    case 'channel':
      return {
        title: translateUi('Kênh liên lạc'),
        tab: null,
        page: isStaff && allowed('communication.channel.read') && (
          <ChannelPage
            dependencies={d}
            channelId={route.id}
            messageId={route.messageId}
            actorId={identity.id}
            canSend={allowed('communication.message.send')}
            onNavigationState={setNavigation}
            openStream={openChannelStream}
          />
        ),
      };
    case 'managed-checkout':
      return {
        title: translateUi('Tiến trình trả phòng'),
        tab: 'dispatch',
        page: canNativeCheckout && (
          <CheckoutProgressPage
            dependencies={d}
            id={route.id}
            native
            actorId={identity.id}
            isStaff={isStaff}
            onNavigationState={setNavigation}
            openStream={openChannelStream}
            access={access}
            timeZone={timeZone}
            onTask={allowed('task.task.read') ? (id) => push({ name: 'task', id }) : undefined}
          />
        ),
      };
    case 'checkout':
      return {
        title: translateUi('Tiến trình trả phòng'),
        tab: 'dispatch',
        page: canCheckOut && (
          <CheckoutProgressPage
            dependencies={d}
            id={route.id}
            native={false}
            actorId={identity.id}
            isStaff={isStaff}
            onNavigationState={setNavigation}
            openStream={openChannelStream}
            access={access}
            timeZone={timeZone}
            onTask={allowed('task.task.read') ? (id) => push({ name: 'task', id }) : undefined}
          />
        ),
      };
    case 'cash-shift':
      return {
        title: translateUi('Ca thu ngân'),
        tab: 'booking',
        page: canReadShift && (
          <CashShiftPage
            dependencies={d}
            canOpen={allowed('finance.cash_shift.open')}
            canClose={allowed('finance.cash_shift.close')}
            onNavigationState={setNavigation}
          />
        ),
      };
    case 'dispatch':
      return {
        title: translateUi('Công việc'),
        tab: 'dispatch',
        page: (allowed('task.task.read') || canBooking || canNativePending) && (
          <YStack flex={1} minHeight={0} padding={16} gap={16} style={{ overflowY: 'auto' }}>
            {allowed('task.task.read') ? (
              <DispatchPage
                access={access}
                onNavigationState={setNavigation}
                view={context.dispatchView}
                onViewChange={context.setDispatchView}
                dependencies={d}
                canReadRoom={allowed('property.room.read')}
                canReadStaff={allowed('staff.account.read')}
                onTask={(id) => push({ name: 'task', id })}
                onCreate={canCreateTask ? () => push({ name: 'create-task' }) : undefined}
                relatedWork={
                  canBooking || canNativePending
                    ? (onCountChange) => (
                        <CheckoutRequests
                          onCountChange={onCountChange}
                          dependencies={d}
                          canReadLegacy={canBooking}
                          canReadNative={canNativePending}
                          onOpen={(id) => push({ name: 'checkout', id })}
                          onOpenReservation={(id) => push({ name: 'managed-checkout', id })}
                        />
                      )
                    : undefined
                }
              />
            ) : (
              <CheckoutRequests
                dependencies={d}
                canReadLegacy={canBooking}
                canReadNative={canNativePending}
                onOpen={(id) => push({ name: 'checkout', id })}
                onOpenReservation={(id) => push({ name: 'managed-checkout', id })}
              />
            )}
          </YStack>
        ),
      };
    case 'staff':
      return {
        title: translateUi('Nhân viên'),
        tab: 'staff',
        page: allowed('staff.account.read') && (
          <StaffPage
            dependencies={d}
            view={context.staffView}
            onViewChange={context.setStaffView}
            canReadActivity={allowed('staff.activity.read')}
            canReadRoom={allowed('property.room.read')}
            canReadTasks={allowed('task.task.read')}
            onTask={(id) => push({ name: 'task', id })}
          />
        ),
      };
    case 'create-task':
      return {
        title: translateUi('Tạo công việc nội bộ'),
        tab: 'dispatch',
        page: canCreateTask && (
          <CreateTaskPage
            inDialog={popupActive}
            onCancel={() => navigate(() => setRoutes((previous) => previous.slice(0, -1)))}
            canReadRooms={allowed('property.room.read')}
            onNavigationState={setNavigation}
            dependencies={d}
            initialRoomId={route.roomId}
            onCreated={(id) => setRoutes((previous) => [...previous.slice(0, -1), { name: 'task', id }])}
          />
        ),
      };
    case 'task':
      return {
        title: translateUi('Chi tiết công việc'),
        tab: 'dispatch',
        page: allowed('task.task.read') && (
          <TaskDetailPage
            inDialog={popupActive}
            onCashShift={canReadShift ? openCashShift : undefined}
            openChannelStream={openChannelStream}
            onBackChange={reportBack}
            onTitleChange={reportTitle}
            onNavigationState={setNavigation}
            dependencies={d}
            id={route.id}
            access={access}
            actorId={identity.id}
          />
        ),
      };
    default:
      return null;
  }
}
