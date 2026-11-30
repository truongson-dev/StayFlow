import { useCallback, useEffect, useState } from 'react';
import { OnboardingAnchor, OnboardingGuide, ToastNotice, Button, Text } from '@di/ui';
import { accessDuringWorkShift, hasPermission, type MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import { HotelTimeZoneProvider, describeError, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { CheckinHandoffDialog } from '@/widgets/checkin-handoff';
import { CashShiftPrompt } from '@/widgets/cash-shift-prompt';
import { WorkShiftPanel } from '@/widgets/work-shift';
import { OperationsShell } from '@/widgets/operations-shell';
import { DiAgentStatus, usePmsAgent } from '@/widgets/diagent';
import { useAppRuntime } from '../providers';
import { arrivalScreen } from './arrival-screens';
import { HotelContextPending } from './hotel-context-pending';
import { LeaveDraftDialog } from './leave-draft-dialog';
import { operationsAbilities } from './operations-abilities';
import {
  activeRailAction,
  containsContent,
  hidesHeading,
  isArrivalRoute,
  isCheckoutInspection,
  isCheckoutProgressRoute,
  isSidebarRoute,
  routeSectionKey,
  routeSectionStyle,
  usesCompactLayout,
  worksWithoutHotelContext,
} from './operations-route';
import type { OperationsScreen, ScreenContext, WorkspaceOperations } from './operations-screen';
import { ScreenPopup } from './screen-popup';
import { settingsScreen } from './settings-screens';
import { useAppUpdateSurfaces } from './use-app-update-surfaces';
import { useArrivalState } from './use-arrival-state';
import { useCheckinHandoffs } from './use-checkin-handoffs';
import { useHotelContext } from './use-hotel-context';
import { useNotificationInbox } from './use-notification-inbox';
import { useNotificationRouting } from './use-notification-routing';
import { useOperationsNavigation } from './use-operations-navigation';
import { translatedTourSteps, useOperationsTour } from './use-operations-tour';
import { useRouteViewRestore } from './use-route-view-restore';
import { useWorkViews } from './use-work-views';
import { useWorkspaceDuty } from './use-workspace-duty';
import { workScreen } from './work-screens';

interface Props {
  accommodationId: string;
  identity: Identity;
  access: MyAccess;
}
export function OperationsApp(props: Props) {
  useUiLanguage();
  const runtime = useAppRuntime();
  const [operations, setOperations] = useState<WorkspaceOperations | null>(null);
  useEffect(() => {
    const value = runtime.operations(props.accommodationId);
    setOperations(value);
    return () => value.dispose();
  }, [runtime, props.accommodationId]);
  if (!operations) return <Text role="status">{translateUi('Đang mở phiên làm việc…')}</Text>;
  return <OperationsNavigation {...props} operations={operations} />;
}

/** Wires the workspace: duty, hotel context and screen stack, the screen groups and the operations shell. */
function OperationsNavigation({
  identity,
  access: grantedAccess,
  operations,
}: Props & { operations: WorkspaceOperations }) {
  useUiLanguage();
  const runtime = useAppRuntime();
  const updates = useAppUpdateSurfaces();
  const workViews = useWorkViews();
  const arrival = useArrivalState();
  const d = operations.dependencies;
  const isStaff = identity.type === 'STAFF';
  const { foreground, duty, requiresShift, workspaceReady, notificationsReady, ...shiftControl } = useWorkspaceDuty({
    runtime,
    dependencies: d,
    isStaff,
    access: grantedAccess,
    stopWorkShift: () => operations.stopWorkShift(),
  });
  const access = accessDuringWorkShift(grantedAccess, duty.onDuty && workspaceReady)!;
  const unread = useNotificationInbox({
    runtime,
    dependencies: d,
    staffId: identity.id,
    isStaff,
    ready: notificationsReady,
  });
  const openChannelStream = useCallback(
    (channelId: string) => {
      const handle = runtime.communication.channel(d.accommodationId, channelId);
      handle.startStream();
      return () => {
        void handle.dispose().catch(runtime.reportError);
      };
    },
    [runtime, d.accommodationId],
  );
  const allowed = (code: string) => hasPermission(access, code);
  const hotel = useHotelContext(d, allowed);
  const { accommodation, operationalContext, contextReady, timeZone, nativePms } = hotel;
  const abilities = operationsAbilities(access, nativePms);
  const { canManual, canManaged, canBooking, canOpenShift, canCloseShift, tabs } = abilities;
  const pmsAbilities = { sync: allowed('property.pms_sync.realtime'), onboard: abilities.canPmsOnboard };
  // DiAgent reads the PMS only for a hotel known to run an external one; the daily reading needs its time zone.
  const pmsAgent = usePmsAgent(runtime.pms, {
    enabled: workspaceReady && nativePms === false && allowed('property.room.read'),
    abilities: pmsAbilities,
    timeZone: contextReady ? timeZone : null,
  });
  const pmsAgentStatus = pmsAgent.status && (
    <DiAgentStatus agent={pmsAgent} onOpen={() => push({ name: 'pms-sync' })} />
  );
  const canReceiveHandoff = workspaceReady && allowed('booking.stay.check_in') && allowed('guest.checkin_group.read');
  const [handoffs, setHandoffs] = useCheckinHandoffs({
    runtime,
    sessionScope: d.sessionScope,
    accommodationId: d.accommodationId,
    staffId: identity.id,
    enabled: canReceiveHandoff,
    activeGroupCode: arrival.pendingGroupCode,
  });
  const { tourSteps, onboarding } = useOperationsTour({
    runtime,
    dependencies: d,
    identity,
    isStaff,
    tabs,
    access: {
      receiveGuests: canManual,
      readRooms: allowed('property.room.read'),
      readTasks: allowed('task.task.read'),
      assignTasks: allowed('task.task.assign'),
      checkoutProgress: abilities.canNativePending || abilities.canCheckOut,
    },
    requiresShift,
    dutyReady: duty.isSuccess,
  });
  const nav = useOperationsNavigation({
    tabs,
    canBooking,
    canManaged,
    canManual,
    accessRevision: grantedAccess.revision,
    workspaceReady,
    sessionScope: d.sessionScope,
    onboarding,
    tourSteps,
    shiftOpen: shiftControl.shiftOpen,
    handoffPending: Boolean(handoffs[0]),
    currentScreen: () => screen,
  });
  const { routes, route, popup, popupActive, navigation, setNavigation, leave, setLeave, viewBack } = nav;
  const { tourSafe, navigate, push, closePopup, root } = nav;
  const [policy] = useState(() => operations.configureBusinessPolicy());
  const [flag] = useState(() => operations.configureSystemFlag());
  const hotelName = accommodation.data?.name ?? 'StayFlow';
  const arrivalComplete = isArrivalRoute(route) && navigation.completed;
  const checkoutProgress = isCheckoutProgressRoute(route);
  const checkoutInspection = isCheckoutInspection(route, routes.at(-2));
  const notifications = useNotificationRouting({
    dependencies: d,
    staffId: notificationsReady ? identity.id : null,
    access: grantedAccess,
    pending: navigation.pending,
    push,
  });
  const { alerts } = notifications;
  useRouteViewRestore({ route, navigation, setLeave, scrollPositions: nav.scrollPositions });
  const context: ScreenContext = {
    dependencies: d,
    identity,
    access,
    allowed,
    abilities,
    isStaff,
    timeZone,
    popupActive,
    push,
    navigate,
    setRoutes: nav.setRoutes,
    setNavigation,
    reportTitle: nav.reportTitle,
    reportBack: nav.reportBack,
    openChannelStream,
  };
  const screen: OperationsScreen = arrivalScreen(route, {
    ...context,
    arrival,
    process: operations.checkInProcess,
    pmsAgentStatus,
    popup,
    closePopup,
  }) ??
    workScreen(route, {
      ...context,
      duty,
      notificationsReady,
      openNotification: notifications.open,
      ...workViews,
    }) ??
    settingsScreen(route, {
      ...context,
      operations,
      signOut: runtime.signOut,
      onboarding,
      hotelName,
      accommodation: accommodation.data,
      notificationSettings: alerts.settings,
      updateCard: updates.card,
      policy,
      flag,
      pmsAgent,
      pmsAbilities,
      nativePms,
      contextReady,
      activityViews: nav.activityViews,
      shift: duty.shift,
    }) ?? { title: '', page: undefined, tab: null };
  const { title, page, tab } = screen;
  const sidebarPage = isSidebarRoute(route);
  const shiftPanel = isStaff ? (
    <WorkShiftPanel
      duty={duty}
      dependencies={{ ...d, now: runtime.sessionStore.now }}
      stop={shiftControl.stopShift}
      timeZone={timeZone}
      open={shiftControl.shiftOpen}
      onOpenChange={shiftControl.setShiftOpen}
    />
  ) : undefined;
  if (hotel.canReadContext && !contextReady && !worksWithoutHotelContext(route))
    return (
      <HotelContextPending
        updateBanner={updates.banner}
        dutyControl={shiftPanel}
        tabs={tabs}
        onTab={root}
        actorName={identity.name}
        actorEmail={identity.email}
        onSettings={() => push({ name: 'settings' })}
        onProfile={() => push({ name: 'profile' })}
        contextError={operationalContext.error}
        accommodationError={accommodation.error}
        onRetry={() => {
          void operationalContext.refetch();
          if (allowed('property.accommodation.read')) void accommodation.refetch();
        }}
        updateGuide={updates.guide}
      />
    );
  const hideHeading = hidesHeading(route);
  const back = () => navigate(() => nav.setRoutes((previous) => previous.slice(0, -1)));
  return (
    <HotelTimeZoneProvider value={timeZone}>
      <OperationsShell
        updateBanner={updates.banner}
        dutyControl={shiftPanel}
        hideHeading={hideHeading}
        headingActions={!hideHeading && route.name !== 'pms-sync' ? pmsAgentStatus : undefined}
        notificationLayout={route.name === 'notifications'}
        activeAction={activeRailAction(route, identity.id)}
        containedContent={containsContent(route)}
        unreadCount={notificationsReady ? unread.data?.count : undefined}
        onNotifications={isStaff ? () => push({ name: 'notifications' }) : undefined}
        dispatchLayout={route.name === 'dispatch'}
        compactLayout={usesCompactLayout(route)}
        actorName={identity.name}
        actorEmail={identity.email}
        title={
          popupActive
            ? popup.current!.title
            : arrivalComplete
              ? translateUi('Nhận phòng thành công')
              : (nav.viewTitle ?? title)
        }
        tab={popupActive ? popup.current!.tab : tab}
        tabs={tabs}
        onTab={root}
        onSettings={() => push({ name: 'settings' })}
        onProfile={() => push({ name: 'profile' })}
        onBack={sidebarPage ? undefined : (viewBack ?? (routes.length > 1 ? back : undefined))}
      >
        <OnboardingGuide
          position={tourSafe ? onboarding.position : null}
          onNext={onboarding.next}
          onBack={onboarding.back}
          onSkip={onboarding.skip}
          onComplete={onboarding.complete}
          onPause={onboarding.pause}
          onSelectStep={onboarding.jump}
          onResume={onboarding.resume}
          resumePosition={onboarding.resumePosition}
          steps={translatedTourSteps(tourSteps)}
        />
        {onboarding.saveFailed && (
          <ToastNotice
            tone="error"
            eventKey={onboarding.saveError}
            action={{ label: translateUi('Thử lại'), onPress: onboarding.retrySave }}
          >
            {translateUi('Chưa lưu được trạng thái hướng dẫn.')}
          </ToastNotice>
        )}
        {Boolean(shiftControl.shiftError) && (
          <ToastNotice tone="error" eventKey={shiftControl.shiftError}>
            {translateMessage(describeError(shiftControl.shiftError, { timeZone }))}
          </ToastNotice>
        )}
        {alerts.error && (
          <ToastNotice tone="error" eventKey={alerts.error}>
            {translateUi('Không kết nối được thông báo')}
          </ToastNotice>
        )}
        {canReceiveHandoff && handoffs[0] && !leave && !navigation.pending && (
          <CheckinHandoffDialog
            key={handoffs[0].id}
            dependencies={d}
            code={handoffs[0].code}
            onShown={operations.checkInProcess.codeEntryShown}
            onClose={() => setHandoffs((previous) => previous.slice(1))}
            onAccept={() => {
              const incoming = handoffs[0]!;
              navigate(() => {
                setHandoffs((previous) => previous.filter((item) => item.id !== incoming.id));
                arrival.setPendingGroupCode(incoming.code);
                arrival.setArrivalBookingId(null);
                nav.setRoutes([{ name: 'booking' }]);
              });
            }}
          />
        )}
        {isStaff && (
          <CashShiftPrompt
            dependencies={d}
            staffId={identity.id}
            // Native PMS only: an external PMS hotel keeps its cash in the PMS and gets no popup.
            enabled={workspaceReady && nativePms === true && duty.onDuty && (canOpenShift || canCloseShift)}
            clear={tourSafe && onboarding.settled && onboarding.position === null && route.name !== 'cash-shift'}
            canOpen={canOpenShift}
            canClose={canCloseShift}
            canReadStaff={allowed('staff.account.read')}
            shiftEnd={duty.shift?.expectedEndAt ?? null}
            shiftRemainingMs={duty.getRemainingMs}
            foreground={foreground}
            timeZone={timeZone}
            onCloseShift={() => push({ name: 'cash-shift' })}
          />
        )}
        {notifications.notice && (
          <ToastNotice tone="info">{translateUi('Bạn không có quyền mở nội dung của thông báo này.')}</ToastNotice>
        )}
        {nav.navigationNotice && navigation.pending && (
          <ToastNotice tone="info">{translateUi('Đang xử lý. Vui lòng chờ trước khi chuyển màn hình.')}</ToastNotice>
        )}
        {leave && (
          <LeaveDraftDialog
            pending={navigation.pending}
            onDiscard={() => {
              const action = leave;
              setLeave(null);
              setNavigation({ dirty: false, pending: false });
              action();
            }}
            onKeepEditing={() => setLeave(null)}
          />
        )}
        <section inert={Boolean(leave)} key={routeSectionKey(route)} style={routeSectionStyle(route)}>
          {!popupActive && route.name === 'dispatch' && page ? (
            <OnboardingAnchor id="extension:work-list" flex={1} minHeight={0}>
              {page}
            </OnboardingAnchor>
          ) : (
            (popupActive ? popup.current!.page : page) || (
              <>
                <Text>{translateUi('Quyền truy cập màn hình này đã thay đổi.')}</Text>
                <Button intent="outline" onPress={() => nav.setRoutes([{ name: 'profile' }])}>
                  {translateUi('Về hồ sơ')}
                </Button>
              </>
            )
          )}
        </section>
        {popupActive && (
          <ScreenPopup
            title={nav.popupTitle ?? title}
            arrivalComplete={arrivalComplete}
            checkoutProgress={checkoutProgress}
            checkoutInspection={checkoutInspection}
            pending={navigation.pending}
            dirty={navigation.dirty}
            onBack={viewBack || routes.length > popup.current!.depth + 1 ? (viewBack ?? back) : undefined}
            onClose={closePopup}
            onBackToProgress={back}
          >
            {page}
          </ScreenPopup>
        )}
        {updates.guide}
      </OperationsShell>
    </HotelTimeZoneProvider>
  );
}
