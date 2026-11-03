import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { useRouter } from 'next/navigation';
import type { Identity } from '@repo/entities/session';
import type { RoomTypeWorkflow } from '@/pages/owner-rooms';
import type { ConsoleRuntime } from '../providers/runtime';
import type { RecordNavigation } from './use-record-navigation';
import type { WorkspaceAccess } from './use-workspace-access';

// The root Vitest run has no `@/` alias: every page stands in as its name, which is what the dispatch is checked by.
vi.mock('@/pages/account-settings', () => ({ AccountSettingsPage: 'AccountSettingsPage' }));
vi.mock('@/pages/app-downloads', () => ({ AppDownloadsPage: 'AppDownloadsPage' }));
vi.mock('@/pages/app-updates', () => ({ AppUpdatesPage: 'AppUpdatesPage' }));
vi.mock('@/pages/subscription-prices', () => ({ SubscriptionPricesPage: 'SubscriptionPricesPage' }));
vi.mock('@/pages/subscriptions', () => ({ SubscriptionsPage: 'SubscriptionsPage' }));
vi.mock('@/pages/admin-permissions', () => ({ AdminPermissionsPage: 'AdminPermissionsPage' }));
vi.mock('@/pages/agency-conversation', () => ({ AgencyConversationPage: 'AgencyConversationPage' }));
vi.mock('@/pages/agency-team', () => ({ AgencyTeamPage: 'AgencyTeamPage' }));
vi.mock('@/pages/provider-accounts', () => ({ ProviderAccountsPage: 'ProviderAccountsPage' }));
vi.mock('@/pages/provider-clients', () => ({ ProviderClientsPage: 'ProviderClientsPage' }));
vi.mock('@/pages/provider-tickets', () => ({ ProviderTicketsPage: 'ProviderTicketsPage' }));
vi.mock('@/pages/provider-trial-requests', () => ({ ProviderTrialRequestsPage: 'ProviderTrialRequestsPage' }));
vi.mock('@/pages/owner-channels', () => ({ OwnerChannelsPage: 'OwnerChannelsPage' }));
vi.mock('@/pages/owner-rooms', () => ({ OwnerRoomsPage: 'OwnerRoomsPage' }));
vi.mock('@/pages/owner-settings', () => ({ OwnerSettingsPage: 'OwnerSettingsPage' }));
vi.mock('@/pages/owner-tickets', () => ({ OwnerTicketsPage: 'OwnerTicketsPage' }));
vi.mock('@/pages/hotel-einvoices', () => ({ HotelEinvoicesPage: 'HotelEinvoicesPage' }));
vi.mock('@/pages/hotel-finance', () => ({ HotelFinancePage: 'HotelFinancePage' }));
vi.mock('@/pages/hotel-inventory', () => ({ HotelInventoryPage: 'HotelInventoryPage' }));
vi.mock('@/pages/hotel-tasks', () => ({ HotelTasksPage: 'HotelTasksPage' }));
vi.mock('@/widgets/external-pms-blocked', () => ({ ExternalPmsBlockedDialog: 'ExternalPmsBlockedDialog' }));
vi.mock('@/shared/i18n', () => ({ useConsoleText: () => ({ t: (key: string) => key }) }));
vi.mock('@di/ui', () => ({ Text: 'Text', YStack: 'YStack' }));
vi.mock('next/dynamic', () => ({ default: () => 'OwnerWorkflowPage' }));
vi.mock('./hotel-workspace', () => ({ HotelWorkspace: 'HotelWorkspace' }));
vi.mock('./owner-assistant-workspace', () => ({ OwnerAssistantWorkspace: 'OwnerAssistantWorkspace' }));
vi.mock('./owner-members-workspace', () => ({ OwnerMembersWorkspace: 'OwnerMembersWorkspace' }));
import { workspaceScreen } from './workspace-screen';

const hotel = { id: 'hotel-1', name: 'Hoa Sen', timeZone: 'Asia/Ho_Chi_Minh', pmsMode: 'NATIVE' };
const roomTypeWorkflow = (() => undefined) as unknown as RoomTypeWorkflow;

function screenAt(type: string, path: string, overrides: { showGate?: boolean; staff?: boolean } = {}) {
  const staff = overrides.staff ?? type === 'STAFF';
  const owner = type === 'OWNER';
  const accommodation = owner || staff ? hotel : undefined;
  return workspaceScreen({
    runtime: { client: {}, getScope: () => 'scope', processSteps: () => ({}) } as unknown as ConsoleRuntime,
    sessionScope: 'scope',
    identity: { type, id: 'account', email: 'a@example.test', roleCodes: [] } as unknown as Identity,
    access: {
      staff,
      staffHotelId: staff ? hotel.id : '',
      accessHotelId: owner || staff ? hotel.id : '',
      hotelAdministrator: owner,
      platform: type === 'ADMIN' || type === 'AGENCY',
      permissionCodes: [],
      hotelPermissions: [],
      accommodation,
      menu: [],
      navigation: [],
      duty: { isPending: false, isError: false, onDuty: true },
    } as unknown as WorkspaceAccess,
    path,
    view: path.split('/').filter(Boolean).slice(2).join('/'),
    searchParams: null,
    navigate: () => undefined,
    deps: { client: {} as ConsoleRuntime['client'], sessionScope: 'scope', getScope: () => 'scope' },
    can: () => true,
    canImportData: false,
    hotelTimeZone: hotel.timeZone,
    backOffice: accommodation as WorkspaceAccess['accommodation'],
    operationsHotelId: accommodation?.id,
    guideMode: false,
    showGuide: () => undefined,
    records: {} as RecordNavigation,
    roomTypeWorkflow,
    router: {} as ReturnType<typeof useRouter>,
    showGate: overrides.showGate ?? false,
    blocked: undefined,
    previousPath: undefined,
    fallback: '/account',
    profile: { roleText: 'Chủ khách sạn', accountName: undefined },
  });
}

// The root Vitest run compiles JSX to `React.createElement`.
beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());

describe('workspaceScreen', () => {
  it('shows nothing behind the plan gate', () => {
    expect(screenAt('OWNER', '/account', { showGate: true })).toBeNull();
  });

  it('opens the account page before any screen group', () => {
    expect(screenAt('ADMIN', '/account')?.type).toBe('AccountSettingsPage');
  });

  it.each([
    ['OWNER', '/owner/subscriptions'],
    ['AGENCY', '/provider/subscriptions'],
    ['ADMIN', '/admin/subscriptions'],
  ])('opens plan subscriptions for %s as that actor', (type, path) => {
    const screen = screenAt(type, path);
    expect(screen?.type).toBe('SubscriptionsPage');
    expect(screen?.props).toMatchObject({ actorType: type });
  });

  it('opens the separate pricing page for Admin', () => {
    expect(screenAt('ADMIN', '/admin/subscription-prices')?.type).toBe('SubscriptionPricesPage');
  });

  it('never opens another persona’s subscriptions screen', () => {
    expect(screenAt('OWNER', '/admin/subscriptions')).toBeNull();
    expect(screenAt('OWNER', '/admin/subscription-prices')).toBeNull();
    expect(screenAt('AGENCY', '/admin/subscription-prices')).toBeNull();
    expect(screenAt('STAFF', '/owner/subscriptions')).toBeNull();
  });

  it('opens hotel clients read-only for the Admin', () => {
    const screen = screenAt('ADMIN', '/admin/clients/hotel-1');
    expect(screen?.type).toBe('ProviderClientsPage');
    expect(screen?.props).toMatchObject({ readOnly: true, basePath: '/admin/clients', view: 'hotel-1' });
  });

  it('gives the Owner rooms page the App room type workflow', () => {
    const screen = screenAt('OWNER', '/owner/rooms');
    expect(screen?.type).toBe('OwnerRoomsPage');
    expect(screen?.props).toMatchObject({ roomTypeWorkflow, accommodationId: hotel.id });
  });

  it('routes a Staff to the back office before the remaining hotel screens', () => {
    expect(screenAt('STAFF', '/hotel/finance/debts')?.type).toBe('HotelFinancePage');
    expect(screenAt('STAFF', '/hotel/bookings')?.type).toBe('HotelWorkspace');
  });

  it('opens the read-only task workspace in the existing hotel scope', () => {
    const screen = screenAt('STAFF', '/hotel/tasks');
    expect(screen?.type).toBe('HotelTasksPage');
    expect(screen?.props).toMatchObject({ accommodationId: hotel.id, filters: { status: 'open' }, page: 0 });
    expect(screenAt('ADMIN', '/hotel/tasks')).toBeNull();
  });
});
