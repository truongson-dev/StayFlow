import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { ScrollView } from 'react-native';
import { hasPermission, type MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import { CreateStaffPage, StaffActivityPage, StaffDetailPage, StaffPage } from '../../pages/staff';
import { StaffAccessPage } from '../../pages/staff-access';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceDependencies } from './workspace-context';
import type { WorkspaceFeatures } from './use-workspace-features';
import type { Screen } from './workspace-screen';

/** The staff list; it owns its scrolling, outside the workspace scroll. */
export function StaffListScreen({
  runtime,
  dependencies,
  canCreateStaff,
  features,
  open,
}: {
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  canCreateStaff: boolean;
  features: WorkspaceFeatures | null;
  open: (next: Screen) => void;
}) {
  return (
    <StaffPage
      dependencies={{ ...dependencies, getSessionScope: runtime.getSessionScope }}
      onOpen={(staff) => open({ name: 'staff-detail', staff })}
      onCreate={canCreateStaff && features ? () => open({ name: 'create-staff' }) : undefined}
    />
  );
}

/** A staff member's detail, status, access and activity, and creating a staff account. */
export function StaffScreens({
  screen,
  runtime,
  dependencies,
  identity,
  access,
  canReadStaff,
  canCreateStaff,
  features,
  scroll,
  open,
  setScreens,
}: {
  screen: Screen;
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  identity: Identity;
  access: MyAccess | undefined;
  canReadStaff: boolean;
  canCreateStaff: boolean;
  features: WorkspaceFeatures | null;
  scroll: RefObject<ScrollView | null>;
  open: (next: Screen) => void;
  setScreens: Dispatch<SetStateAction<Screen[]>>;
}) {
  return (
    <>
      {screen.name === 'staff-detail' && canReadStaff && (
        <StaffDetailPage
          dependencies={dependencies}
          key={screen.staff.id}
          staff={screen.staff}
          onActivities={
            hasPermission(access, 'staff.activity.read') || screen.staff.id === identity.id
              ? (staff) => open({ name: 'staff-activity', staff })
              : undefined
          }
          onAccess={
            hasPermission(access, 'authorization.staff_access.read') && features
              ? (staff) => open({ name: 'staff-access', staff })
              : undefined
          }
          onStatus={
            features && hasPermission(access, 'staff.account.update')
              ? async (active) => {
                  const updated = await features.operations.setStaffActive(screen.staff.id, active);
                  setScreens((previous) =>
                    previous.map((item) =>
                      'staff' in item && item.staff.id === updated.id ? { ...item, staff: updated } : item,
                    ),
                  );
                  return updated;
                }
              : undefined
          }
        />
      )}
      {screen.name === 'staff-access' &&
        hasPermission(access, 'authorization.staff_access.read') &&
        features &&
        access && (
          <StaffAccessPage
            key={screen.staff.id}
            dependencies={features.operations.dependencies}
            staff={screen.staff}
            actor={access}
            createFlows={features.operations.permissions}
            onModeChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
          />
        )}
      {screen.name === 'staff-activity' &&
        (hasPermission(access, 'staff.activity.read') || screen.staff.id === identity.id) && (
          <StaffActivityPage
            key={screen.staff.id}
            dependencies={{ ...dependencies, getSessionScope: runtime.getSessionScope }}
            staff={screen.staff}
            onPageChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
          />
        )}
      {screen.name === 'create-staff' && canCreateStaff && features && access && (
        <CreateStaffPage
          dependencies={features.operations.dependencies}
          feature={features.createStaff}
          access={access}
          onCreated={(staff) => setScreens((previous) => [...previous.slice(0, -1), { name: 'staff-detail', staff }])}
        />
      )}
    </>
  );
}
