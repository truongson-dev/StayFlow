import type { ReactNode, RefObject } from 'react';
import type { Accommodation } from '@repo/entities/property';
import type { useCurrentWorkShift } from '@repo/entities/staff';
import type { PmsAgentAbilities } from '@repo/features/sync-pms';
import type { useUserOnboarding } from '@repo/features/user-onboarding';
import { translateUi } from '@/shared/lib';
import { getDisplayWindow } from '@/shared/platform';
import { SupportListPage, SupportCreatePage, SupportDetailPage } from '@/pages/support';
import { PmsSyncPage } from '@/pages/pms-sync';
import { ProfilePage } from '@/pages/profile';
import { StaffProfilePage } from '@/pages/staff-profile';
import { SettingsPage, HotelConfigurationPage, DisplayPreferencesPage } from '@/pages/settings';
import { HotelInformationPage } from '@/pages/hotel-information';
import { BusinessPolicyPage } from '@/pages/business-policy';
import { SystemSettingsPage } from '@/pages/system-settings';
import type { ActivityViewState } from '@/widgets/staff-activity';
import type { PmsAgent } from '@/widgets/diagent';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { OperationsScreen, ScreenContext, WorkspaceOperations } from './operations-screen';
import type { Route } from './operations-route';
import type { useNotificationAlerts } from './use-notification-alerts';

export interface SettingsScreenContext extends ScreenContext {
  operations: WorkspaceOperations;
  signOut: PlatformRuntime['signOut'];
  onboarding: ReturnType<typeof useUserOnboarding>;
  hotelName: string;
  accommodation: Accommodation | undefined;
  notificationSettings: ReturnType<typeof useNotificationAlerts>['settings'];
  updateCard: ReactNode;
  policy: ReturnType<WorkspaceOperations['configureBusinessPolicy']>;
  flag: ReturnType<WorkspaceOperations['configureSystemFlag']>;
  pmsAgent: PmsAgent;
  pmsAbilities: PmsAgentAbilities;
  nativePms: boolean | undefined;
  contextReady: boolean;
  activityViews: RefObject<WeakMap<Route, ActivityViewState>>;
  shift: ReturnType<typeof useCurrentWorkShift>['shift'];
}

/** The person and the hotel: profile, settings, support requests, hotel configuration and DiAgent. */
export function settingsScreen(route: Route, context: SettingsScreenContext): OperationsScreen | null {
  const { dependencies: d, identity, access, allowed, timeZone, push, navigate, setRoutes, setNavigation } = context;
  const { hotelName, activityViews, pmsAbilities, contextReady } = context;
  const { canPmsOnboard, tabs } = context.abilities;
  switch (route.name) {
    case 'profile':
      return {
        title: translateUi('Hồ sơ cá nhân'),
        tab: null,
        page: (
          <ProfilePage
            onEditProfile={
              identity.type === 'STAFF' && allowed('staff.account.read') && allowed('staff.account.update')
                ? () => push({ name: 'staff-profile', id: identity.id })
                : undefined
            }
            dependencies={d}
            hotelName={hotelName}
            activityView={activityViews.current.get(route)}
            onTask={
              allowed('task.task.read')
                ? (id, view) => {
                    activityViews.current.set(route, view);
                    push({ name: 'task', id });
                  }
                : undefined
            }
            identity={identity}
            access={access}
            shift={context.shift}
          />
        ),
      };
    case 'staff-profile':
      return {
        title: route.id === identity.id ? translateUi('Sửa hồ sơ cá nhân') : translateUi('Sửa hồ sơ nhân viên'),
        tab: null,
        page: allowed('staff.account.read') && allowed('staff.account.update') && (
          <StaffProfilePage
            dependencies={d}
            staffId={route.id}
            actorId={identity.id}
            onSave={context.operations.updateStaffProfile}
            onCancel={() => navigate(() => setRoutes((previous) => previous.slice(0, -1)))}
            onNavigationState={setNavigation}
          />
        ),
      };
    case 'pms-sync':
      return {
        title: 'DiAgent',
        tab: null,
        page: allowed('property.room.read') && (
          <PmsSyncPage
            agent={context.pmsAgent}
            abilities={pmsAbilities}
            nativePms={context.nativePms}
            timeZone={contextReady ? timeZone : null}
          />
        ),
      };
    case 'settings': {
      const items = [
        { id: 'hotel', label: translateUi('Thông tin khách sạn'), permission: 'property.accommodation.read' },
        {
          id: 'business-policy',
          label: translateUi('Cấu hình nghiệp vụ'),
          description: translateUi('Thời gian nhắc công việc và chuyển điều phối'),
          permission: 'configuration.business_policy.read',
        },
        {
          id: 'system-settings',
          label: translateUi('Cấu hình hệ thống'),
          description: translateUi('Bật hoặc tắt nhắc công việc tự động'),
          permission: 'configuration.system_flag.read',
        },
      ] as const;
      return {
        title: translateUi('Cài đặt'),
        tab: null,
        page: (
          <SettingsPage
            canShareCheckinLink={allowed('guest.checkin_group.read')}
            notificationSettings={context.notificationSettings}
            dependencies={d}
            onSignOut={async () => {
              await context.signOut.signOut();
            }}
            onNavigationState={setNavigation}
            onShowGuide={() => {
              setRoutes([{ name: tabs[0] ?? 'profile' }]);
              context.onboarding.replay();
            }}
            onPreferences={() => push({ name: 'display-preferences' })}
            onHelp={() => {
              getDisplayWindow().open(
                'https://room.diid.vn/landing-page/huong-dan-su-dung',
                '_blank',
                'noopener,noreferrer',
              );
            }}
            onPrivacy={() => {
              getDisplayWindow().open(
                'https://room.diid.vn/landing-page/chinh-sach-bao-mat#gioi-thieu',
                '_blank',
                'noopener,noreferrer',
              );
            }}
            onTerms={() => {
              getDisplayWindow().open(
                'https://room.diid.vn/landing-page/dieu-khoan-su-dung#dinh-nghia',
                '_blank',
                'noopener,noreferrer',
              );
            }}
            onSupport={() => push({ name: 'support' })}
            accommodation={context.accommodation}
            updateCard={context.updateCard}
            items={[
              ...(allowed('property.accommodation.read')
                ? [
                    {
                      id: 'hotel',
                      label: translateUi('Thông tin khách sạn'),
                      description: translateUi('Hồ sơ và liên hệ'),
                      onOpen: () => push({ name: 'hotel' }),
                    },
                  ]
                : []),
              ...(items.slice(1).some((item) => allowed(item.permission))
                ? [
                    {
                      id: 'hotel-config',
                      label: translateUi('Cấu hình khách sạn'),
                      description: translateUi('Nghiệp vụ và hệ thống'),
                      onOpen: () => push({ name: 'hotel-config' }),
                    },
                  ]
                : []),
              ...(allowed('property.room.read') && canPmsOnboard
                ? [
                    {
                      id: 'pms-sync',
                      label: 'DiAgent',
                      description: translateUi('Đồng bộ PMS'),
                      onOpen: () => push({ name: 'pms-sync' }),
                    },
                  ]
                : []),
            ]}
          />
        ),
      };
    }
    case 'display-preferences':
      return {
        title: translateUi('Tùy chọn hiển thị'),
        tab: null,
        page: <DisplayPreferencesPage onNavigationState={setNavigation} />,
      };
    case 'support':
      return {
        title: translateUi('Yêu cầu hỗ trợ'),
        tab: null,
        page: (
          <SupportListPage
            dependencies={d}
            onCreate={() => push({ name: 'support-create' })}
            onOpen={(id) => push({ name: 'support-detail', id })}
          />
        ),
      };
    case 'support-create':
      return {
        title: translateUi('Tạo yêu cầu hỗ trợ'),
        tab: null,
        page: (
          <SupportCreatePage
            dependencies={d}
            onNavigationState={setNavigation}
            onCreated={(id) => {
              setNavigation({ dirty: false, pending: false });
              setRoutes((previous) => [...previous.slice(0, -1), { name: 'support-detail', id }]);
            }}
          />
        ),
      };
    case 'support-detail':
      return {
        title: translateUi('Chi tiết yêu cầu'),
        tab: null,
        page: route.id && (
          <SupportDetailPage
            dependencies={d}
            id={route.id}
            actorId={identity.id}
            actorType={identity.type}
            onNavigationState={setNavigation}
          />
        ),
      };
    case 'hotel-config':
      return {
        title: translateUi('Cấu hình khách sạn'),
        tab: null,
        page: (
          <HotelConfigurationPage
            dependencies={d}
            hotelName={hotelName}
            canReadBusiness={allowed('configuration.business_policy.read')}
            canReadSystem={allowed('configuration.system_flag.read')}
            onBusiness={() => push({ name: 'business-policy' })}
            onSystem={() => push({ name: 'system-settings' })}
          />
        ),
      };
    case 'hotel':
      return {
        title: translateUi('Thông tin khách sạn'),
        tab: null,
        page: allowed('property.accommodation.read') && (
          <HotelInformationPage
            canReadRooms={allowed('property.room.read')}
            canReadFloors={allowed('property.floor.read')}
            onNavigationState={setNavigation}
            dependencies={d}
            canUpdate={allowed('property.accommodation.update')}
          />
        ),
      };
    case 'business-policy':
      return {
        title: translateUi('Cấu hình nghiệp vụ'),
        tab: null,
        page: allowed('configuration.business_policy.read') && (
          <BusinessPolicyPage
            onNavigationState={setNavigation}
            dependencies={d}
            feature={context.policy}
            canCreate={allowed('configuration.business_policy.create')}
            canUpdate={allowed('configuration.business_policy.update')}
            canDelete={allowed('configuration.business_policy.delete')}
          />
        ),
      };
    case 'system-settings':
      return {
        title: translateUi('Cấu hình hệ thống'),
        tab: null,
        page: allowed('configuration.system_flag.read') && (
          <SystemSettingsPage
            hotelName={hotelName}
            onNavigationState={setNavigation}
            dependencies={d}
            feature={context.flag}
            canCreate={allowed('configuration.system_flag.create')}
            canUpdate={allowed('configuration.system_flag.update')}
            canDelete={allowed('configuration.system_flag.delete')}
          />
        ),
      };
    default:
      return null;
  }
}
