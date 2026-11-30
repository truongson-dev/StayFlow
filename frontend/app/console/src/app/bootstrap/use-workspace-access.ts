import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { useSearchParams } from 'next/navigation';
import { accessDuringWorkShift, myAccessQueryOptions, subscriptionGate } from '@repo/entities/access';
import { myAdminAccessQueryOptions } from '@repo/entities/admin-access';
import {
  accommodationCollectionQueryOptions,
  accommodationQueryOptions,
  isNativePmsMode,
} from '@repo/entities/property';
import type { Identity } from '@repo/entities/session';
import { useCurrentWorkShift } from '@repo/entities/staff';
import { openTicketCountQueryOptions } from '@repo/entities/support';
import {
  canOpenHotelLink,
  hotelSettingsPath,
  ownerWorkspaceHotel,
  readsStaffHotel,
  requestedHotelFromSearch,
} from '../config/hotel-handoff';
import { navigationFor, navigationSettled } from '../config/navigation';
import { ticketCountScope } from '../config/ticket-count';
import type { ConsoleRuntime } from '../providers/runtime';
import { useDocumentForeground } from './use-document-foreground';

/**
 * What the signed-in account may see and do right now: its hotel (chosen by an Owner, fixed for Staff), the effective
 * rights of that hotel or of the platform, the plan gate, the Staff duty and the menu those allow.
 */
export function useWorkspaceAccess({
  runtime,
  sessionScope,
  identity,
  requestedPathname,
  searchParams,
  hotelId,
  selectHotel,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  identity: Identity;
  requestedPathname: string;
  searchParams: ReturnType<typeof useSearchParams>;
  /** The hotel an Owner picked in this workspace, empty until one is picked. */
  hotelId: string;
  /** The workspace's hotel state setter (stable across renders). */
  selectHotel: (id: string) => void;
}) {
  const foreground = useDocumentForeground();
  const hotels = useQuery({
    ...accommodationCollectionQueryOptions(runtime.client, sessionScope),
    enabled: identity.type === 'OWNER',
  });
  // Both Owner and Staff use the selected hotel's effective permission projection.
  const staff = identity.type === 'STAFF';
  const staffHotelId = staff ? (identity.accommodationId ?? '') : '';
  const requestedHotel = requestedHotelFromSearch(requestedPathname, searchParams);
  const ownerHotel = ownerWorkspaceHotel(hotels.data, requestedPathname, searchParams, hotelId);
  const accessHotelId = staff ? staffHotelId : identity.type === 'OWNER' ? (ownerHotel?.id ?? '') : '';
  const hotelAccess = useQuery({
    ...myAccessQueryOptions(runtime.client, sessionScope, accessHotelId),
    enabled: !!accessHotelId,
  });
  const gate = subscriptionGate(identity.type, hotelAccess.data, 'CONSOLE');
  const duty = useCurrentWorkShift({
    client: runtime.client,
    sessionScope,
    accommodationId: staffHotelId,
    now: runtime.sessionStore.now,
    // The server refuses a Staff's duty read while the hotel has no usable plan; the gate dialog is the answer.
    enabled: staff && Boolean(staffHotelId) && gate === null,
    foreground,
  });
  const operationAccess = accessDuringWorkShift(hotelAccess.data, duty.onDuty);
  const hotelPermissions = operationAccess?.permissionCodes ?? [];
  const manager = staff && operationAccess?.roleCodes.includes('manager') === true;
  const hotelAdministrator = identity.type === 'OWNER' || manager;
  const pathname = hotelSettingsPath(requestedPathname, hotelAdministrator);
  const hotelLinkAllowed = canOpenHotelLink(requestedHotel, identity, hotels.data ?? []);
  const staffHotelReadable = !!staffHotelId && readsStaffHotel(operationAccess);
  const staffHotel = useQuery({
    ...accommodationQueryOptions(runtime.client, sessionScope, staffHotelId),
    enabled: staffHotelReadable,
  });
  const accommodation = staff ? staffHotel.data : ownerHotel;
  useEffect(() => {
    if (identity.type === 'OWNER' && requestedHotel && hotelLinkAllowed) selectHotel(requestedHotel);
  }, [identity.type, requestedHotel, hotelLinkAllowed, selectHotel]);
  const platform = identity.type === 'ADMIN' || identity.type === 'AGENCY';
  const access = useQuery({
    ...myAdminAccessQueryOptions(runtime.client, sessionScope),
    enabled: platform,
  });
  const permissionCodes = access.data?.permissionCodes ?? [];
  // `menu` lists every screen of the persona, blocked ones included; `navigation` keeps the ones that can be used,
  // which is what fallbacks, the guided tour and shortcuts to a screen may point at.
  const menu = navigationFor(identity.type, platform ? permissionCodes : undefined, {
    permissions: hotelPermissions,
    native: isNativePmsMode(accommodation),
    nativeKnown: !!accommodation,
    roleCodes: operationAccess?.roleCodes,
  });
  const navigation = menu.filter((item) => !item.blockedReason);
  const ticketCount = ticketCountScope(identity.type, accommodation?.id, permissionCodes);
  const openTickets = useQuery({
    ...openTicketCountQueryOptions(runtime.client, sessionScope, ticketCount?.filter),
    enabled: ticketCount !== null,
  });
  const accessReady = navigationSettled(identity.type, {
    rightsLoaded: platform ? !!access.data : !accessHotelId || !!hotelAccess.data,
    hotelReadable: staffHotelReadable,
    hotelPending: staff ? staffHotel.isPending : hotels.isPending,
  });
  return {
    hotels,
    staff,
    staffHotelId,
    requestedHotel,
    accessHotelId,
    hotelAccess,
    gate,
    duty,
    operationAccess,
    hotelPermissions,
    manager,
    hotelAdministrator,
    pathname,
    hotelLinkAllowed,
    accommodation,
    platform,
    access,
    permissionCodes,
    menu,
    navigation,
    ticketCount,
    openTickets,
    accessReady,
  };
}

export type WorkspaceAccess = ReturnType<typeof useWorkspaceAccess>;
