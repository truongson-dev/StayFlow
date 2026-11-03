import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ToastNotice } from '@di/ui';
import { staffRoleLabel } from '@repo/entities/access';
import { importableSheets } from '@repo/entities/data-import';
import { isNativePmsMode } from '@repo/entities/property';
import type { Identity } from '@repo/entities/session';
import { ConsoleShell } from '@/widgets/console-shell';
import { useConsoleText } from '@/shared/i18n';
import { blockedItemAt } from '../config/blocked-route';
import type { ConsoleRuntime } from '../providers/runtime';
import { pricedRoomTypeWorkflow } from '../providers/priced-room-type';
import { ConsoleUpdateControl } from './console-update-control';
import { PlanGateDialog } from './plan-gate-dialog';
import { SignOutDialog } from './sign-out-dialog';
import { StaffWorkShiftPanel } from './staff-work-shift-panel';
import { useConsoleGuide } from './use-console-guide';
import { usePreviousPath } from './use-previous-path';
import { useRecordNavigation } from './use-record-navigation';
import { useSignOut } from './use-sign-out';
import { useWorkspaceAccess } from './use-workspace-access';
import { HotelLinkDenied, RightsUnavailable, WorkspaceOpening } from './workspace-access-states';
import { GuideNotices, WorkspaceGuide } from './workspace-guide';
import { workspaceHotelSelector } from './workspace-hotel-selector';
import { workspaceNotifications } from './workspace-notifications';
import { workspaceScreen } from './workspace-screen';

/** The signed-in workspace: resolves access and the screen to show, then lays them out in the Console shell. */
export function ConsoleWorkspace({
  runtime,
  sessionScope,
  identity,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  identity: Identity;
}) {
  const router = useRouter();
  const requestedPathname = usePathname() || '/';
  const searchParams = useSearchParams();
  const { t, message } = useConsoleText();
  const [hotelId, setHotelId] = useState('');
  const signOut = useSignOut(runtime);
  const access = useWorkspaceAccess({
    runtime,
    sessionScope,
    identity,
    requestedPathname,
    searchParams,
    hotelId,
    selectHotel: setHotelId,
  });
  const { staff, staffHotelId, accessHotelId, hotelAccess, gate, duty, operationAccess, hotelPermissions } = access;
  const { manager, hotelAdministrator, pathname, hotelLinkAllowed, accommodation, platform } = access;
  const { menu, navigation, ticketCount, openTickets, accessReady } = access;
  const showGate = gate !== null && !(identity.type === 'OWNER' && requestedPathname === '/owner/subscriptions');
  const guide = useConsoleGuide({ runtime, sessionScope, identity, access, t });
  const { tourSteps, onboarding } = guide;
  const fallback = navigation[0]?.path ?? '/account';
  const allowed = menu.some((n) => pathname === n.path || pathname.startsWith(n.path + '/')) || pathname === '/account';
  useEffect(() => {
    if (accessReady && hotelLinkAllowed && !allowed && !showGate) router.replace(fallback);
  }, [allowed, fallback, router, accessReady, hotelLinkAllowed, showGate]);
  const path = allowed ? pathname : fallback;
  // A screen this hotel's external PMS replaces is never mounted; the notice stands in its place (also on a direct link).
  const blocked = blockedItemAt(menu, path);
  // The address, not `path`: `path` shows the fallback while access loads, which is not a page the person visited.
  const previousPath = usePreviousPath(pathname);
  const parts = path.split('/').filter(Boolean);
  const view = parts.slice(2).join('/');
  const roomTypeWorkflow = useMemo(() => pricedRoomTypeWorkflow(runtime.queryClient), [runtime.queryClient]);
  const deps = {
    client: runtime.client,
    sessionScope,
    getScope: runtime.getScope,
  };
  // Effective rights include current plan restrictions; identity type alone grants no UI operation.
  const operationsHotelId = staff ? staffHotelId : accommodation?.id;
  const can = (permission: string) => hotelPermissions.includes(permission);
  // The Excel import writes through the rules of each catalog, so it opens when at least one sheet's rights are held,
  // and it is a StayFlow-PMS feature.
  const canImportData = !!accommodation && isNativePmsMode(accommodation) && importableSheets(can).length > 0;
  // Staff without `property.accommodation.read` get no hotel record; the device zone stands in until they do.
  const hotelTimeZone = accommodation?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const navigate = (p: string) => router.push(p);
  const currentUrl = `${path}${searchParams?.toString() ? `?${searchParams.toString()}` : ''}`;
  const records = useRecordNavigation({ sessionScope, hotelId: operationsHotelId, path, currentUrl, can, navigate });
  // PMS back office pages need the hotel record itself (PMS mode, time zone), so they wait for it.
  const backOffice = (identity.type === 'OWNER' || staff) && accommodation ? accommodation : undefined;
  const section = t(
    path === '/account' ? 'Tài khoản' : (menu.find((n) => path.startsWith(n.path))?.label ?? 'Console'),
  );
  // A page inside a section titles the header itself, the section stays in the breadcrumb (no second heading).
  const subpage = identity.type === 'AGENCY' && path === '/provider/clients/create' ? t('Tạo khách sạn') : undefined;
  const title = subpage ?? section;
  const workspaceRole =
    identity.type === 'ADMIN'
      ? 'Quản trị viên'
      : identity.type === 'OWNER'
        ? 'Chủ khách sạn'
        : staff
          ? 'Nhân viên'
          : 'Đối tác';
  const accountName = identity.name ?? undefined;
  // One role text for the header and the account page: Staff add their translated role names ("Nhân viên · Quản lý").
  const staffRoles = staff
    ? (operationAccess?.roleCodes ?? identity.roleCodes).map((code) => {
        const label = staffRoleLabel(code);
        return label ? message(label) : code;
      })
    : [];
  const roleText = [t(workspaceRole), staffRoles.join(', ')].filter(Boolean).join(' · ');
  const rights = platform ? access.access : hotelAccess;
  // A failed re-read keeps the last rights on screen; only a workspace that never had them waits or reports the failure.
  if ((platform || staff || !!accessHotelId) && !rights.data)
    return (
      <RightsUnavailable
        rights={rights}
        missingStaffHotel={staff && !staffHotelId}
        eventKey={identity}
        onSignOut={() => void runtime.signOut()}
      />
    );
  // Reject mismatched hotel links before any record page can query using the current session's hotel.
  if (accessReady && !hotelLinkAllowed)
    return <HotelLinkDenied onBack={() => navigate(fallback)} onSignOut={() => void runtime.signOut()} />;
  // Wait for the hotel record before mounting pages that derive dates from its time zone. A path outside the
  // navigation paints its fallback (`path`) at once while router.replace brings the URL along.
  if (!accessReady && !showGate) return <WorkspaceOpening />;
  const tourPosition =
    !showGate && !signOut.logoutOpen && (onboarding.replaying || navigation.some((item) => item.path === path))
      ? onboarding.position
      : null;
  return (
    <>
      {showGate && (
        <PlanGateDialog gate={gate} accommodationId={accessHotelId} signOut={signOut} onNavigate={navigate} />
      )}
      <WorkspaceGuide
        runtime={runtime}
        sessionScope={sessionScope}
        router={router}
        path={path}
        tourPosition={tourPosition}
        guide={guide}
      />
      <ConsoleShell
        updateControl={<ConsoleUpdateControl />}
        tourTarget={
          tourPosition !== null && tourPosition >= 0
            ? tourSteps[Math.min(tourPosition, tourSteps.length - 1)]?.targetId
            : undefined
        }
        headerActions={
          staff && !manager ? (
            <StaffWorkShiftPanel
              runtime={runtime}
              sessionScope={sessionScope}
              accommodationId={staffHotelId}
              duty={duty}
              timeZone={hotelTimeZone}
            />
          ) : undefined
        }
        mode={identity.type === 'OWNER' || staff ? 'owner' : 'provider'}
        title={title}
        navigation={menu.map((item) => ({
          ...item,
          label: t(item.label),
          ...(item.path === ticketCount?.path && openTickets.data ? { count: openTickets.data } : {}),
        }))}
        activePath={path}
        onNavigate={navigate}
        accountLabel={identity.email ?? identity.type}
        workspaceLabel={roleText}
        accountName={accountName}
        hotelName={accommodation?.name}
        timeZone={hotelTimeZone}
        breadcrumb={
          path === '/account'
            ? [
                t('Tài khoản'),
                searchParams?.get('tab') === 'access' && accessHotelId ? t('Quyền truy cập') : t('Bảo mật'),
              ]
            : [
                t(
                  identity.type === 'OWNER' || staff ? 'Khách sạn' : identity.type === 'ADMIN' ? 'Quản trị' : 'Đối tác',
                ),
                section,
              ]
        }
        notifications={workspaceNotifications({
          runtime,
          sessionScope,
          identity,
          hotelAdministrator,
          accommodation,
          navigate,
        })}
        hotelSelector={workspaceHotelSelector({ identity, access, path, selectHotel: setHotelId, navigate, t })}
        onSignOut={signOut.open}
      >
        <GuideNotices guide={guide} />
        {signOut.logoutOpen && <SignOutDialog signOut={signOut} />}
        {signOut.logoutFailed && (
          <ToastNotice tone="error">{t('Đã thoát trên thiết bị; không liên hệ được máy chủ.')}</ToastNotice>
        )}
        {workspaceScreen({
          runtime,
          sessionScope,
          identity,
          access,
          path,
          view,
          searchParams,
          navigate,
          deps,
          can,
          canImportData,
          hotelTimeZone,
          backOffice,
          operationsHotelId,
          guideMode: tourPosition !== null,
          showGuide: () => onboarding.replay(),
          records,
          roomTypeWorkflow,
          router,
          showGate,
          blocked,
          previousPath,
          fallback,
          profile: { roleText, accountName },
        })}
      </ConsoleShell>
    </>
  );
}
