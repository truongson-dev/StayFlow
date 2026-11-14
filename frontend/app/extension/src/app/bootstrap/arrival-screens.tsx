import type { ReactNode, RefObject } from 'react';
import { translateUi } from '@/shared/lib';
import { arrivalBookingRoom, GroupArrivalPage, manualArrivalRoute } from '@/pages/group-arrival';
import { BookedArrivalSearchPage } from '@/pages/booked-arrival-search';
import { ManualWalkInPage } from '@/pages/manual-walk-in';
import { WalkInPage } from '@/pages/walk-in';
import { CheckInPage } from '@/pages/check-in';
import { ManagedStaysPage } from '@/pages/managed-stays';
import { StayDetailPage } from '@/pages/stay-detail';
import type { OperationsScreen, ScreenContext } from './operations-screen';
import { returnToArrivalGroup, type Route } from './operations-route';
import type { CheckInProcess } from '@repo/features/check-in-process';
import type { ArrivalState } from './use-arrival-state';
import type { PopupView } from './use-operations-navigation';

export interface ArrivalScreenContext extends ScreenContext {
  arrival: ArrivalState;
  /** The arrival's Process_CheckIn case; the screens tell it what they show. */
  process: CheckInProcess;
  /** DiAgent's status, shown in the stay list header. */
  pmsAgentStatus: ReactNode;
  popup: RefObject<PopupView | null>;
  closePopup: () => void;
}

/** Stays and guest arrivals: the stay list, receiving guests by declaration or by hand, and checking them in. */
export function arrivalScreen(route: Route, context: ArrivalScreenContext): OperationsScreen | null {
  const {
    dependencies: d,
    access,
    allowed,
    timeZone,
    push,
    setRoutes,
    setNavigation,
    reportTitle,
    reportBack,
  } = context;
  const { canCheckIn, canManual, canBooking, canWalkIn, canSearchBookings, canManaged } = context.abilities;
  const {
    pendingGroupCode,
    setPendingGroupCode,
    arrivalPeople,
    setArrivalPeople,
    arrivalBookingId,
    setArrivalBookingId,
    codeEntry,
    setCodeEntry,
  } = context.arrival;
  const { popup, closePopup, process } = context;
  /** A walk-in was admitted: leave the arrival, to the stay list where it was opened from. */
  const walkInCreated = () => {
    setNavigation({ dirty: false, pending: false });
    setArrivalPeople({ code: null, ids: [] });
    if (pendingGroupCode) {
      setRoutes(returnToArrivalGroup);
      return;
    }
    if (popup.current) {
      const { depth } = popup.current;
      setRoutes((previous) => previous.slice(0, depth));
      return;
    }
    setRoutes(canManaged ? [{ name: 'reservation' }] : [{ name: 'booking' }]);
  };
  /** A booking room was checked in: leave the arrival, with its booking kept for the next room. */
  const checkInDone = (bookingId: string) => () => {
    setNavigation({ dirty: false, pending: false });
    setArrivalPeople({ code: null, ids: [] });
    setArrivalBookingId(bookingId);
    if (pendingGroupCode) {
      setRoutes(returnToArrivalGroup);
      return;
    }
    if (popup.current) {
      closePopup();
      return;
    }
    setRoutes([{ name: 'booking' }]);
  };
  const groupArrivalDone = () => {
    setNavigation({ dirty: false, pending: false });
    setPendingGroupCode(null);
    setArrivalPeople({ code: null, ids: [] });
    setArrivalBookingId(null);
    if (popup.current) {
      closePopup();
      return;
    }
    setRoutes([{ name: 'booking' }]);
  };
  switch (route.name) {
    case 'reservation':
      return {
        title: translateUi('Nhận lưu trú'),
        tab: 'reservation',
        page: (
          <ManagedStaysPage
            dependencies={d}
            access={access}
            timeZone={timeZone}
            onOpen={(id) => push({ name: 'stay-detail', id })}
            headerActions={context.pmsAgentStatus}
            onBooked={
              canCheckIn
                ? (id, bookingRoomId) => {
                    setPendingGroupCode(null);
                    setArrivalBookingId(id);
                    setArrivalPeople({ code: null, ids: [] });
                    push({ name: 'manual-check-in', id, bookingRoomId });
                  }
                : undefined
            }
            onReceive={
              canManual
                ? () => {
                    setPendingGroupCode(null);
                    setArrivalBookingId(null);
                    push({ name: 'booking' });
                  }
                : undefined
            }
          />
        ),
      };
    case 'booking':
      return {
        title: translateUi('Nhận khách'),
        tab: 'booking',
        page: (canBooking || canManual) && (
          <GroupArrivalPage
            key={`${pendingGroupCode ?? 'entry'}:${route.id ?? ''}:${route.bookingRoomId ?? ''}`}
            onNavigationState={setNavigation}
            dependencies={d}
            timeZone={timeZone}
            code={pendingGroupCode}
            bookingId={arrivalBookingId}
            preferredBookingRoomId={route.bookingRoomId}
            canReadGroups={allowed('guest.checkin_group.read')}
            canReadBookings={canBooking}
            canReadRoomTypes={allowed('property.room_type.read')}
            canCreate={canWalkIn}
            canCheckIn={canCheckIn}
            canManual={canManual}
            method={codeEntry === route ? 'code' : null}
            onMethod={(method) => setCodeEntry(method === 'code' ? route : null)}
            process={process}
            onManual={() => {
              process.manualChosen();
              push(
                manualArrivalRoute(
                  arrivalBookingRoom(route, arrivalBookingId, canCheckIn),
                  route.roomId,
                  canSearchBookings,
                ),
              );
            }}
            onRoom={(id, bookingRoomId) => {
              setArrivalBookingId(id);
              push({ name: 'booking', id, bookingRoomId });
            }}
            onCode={(code) => {
              setPendingGroupCode(code);
              setArrivalBookingId(route.id ?? null);
              setArrivalPeople({ code: null, ids: [] });
              // The arrival started for one booking room (not cleared with "Đổi mã") opens that room's check-in.
              const room = arrivalBookingRoom(route, arrivalBookingId, canCheckIn);
              if (code && room) push({ name: 'check-in', ...room });
            }}
            onBooking={setArrivalBookingId}
            onCreate={(ids) => {
              setArrivalPeople({ code: pendingGroupCode, ids });
              push({ name: 'walk-in', roomId: route.roomId });
            }}
            onCheckIn={(id, bookingRoomId, ids) => {
              setArrivalPeople({ code: pendingGroupCode, ids });
              push({ name: 'check-in', id, bookingRoomId });
            }}
            onComplete={groupArrivalDone}
            onTitleChange={reportTitle}
            onBackChange={reportBack}
          />
        ),
      };
    case 'walk-in':
      return {
        title: translateUi('Khách vãng lai'),
        tab: 'booking',
        page: canWalkIn && pendingGroupCode && (
          <WalkInPage
            successHeadingInShell
            canReadRooms={allowed('property.room.read')}
            canWaiveEarlySurcharge={allowed('billing.folio.read')}
            dependencies={d}
            timeZone={timeZone}
            initialRoomId={route.roomId}
            groupCode={pendingGroupCode}
            initialPeople={arrivalPeople.code === pendingGroupCode ? arrivalPeople.ids : []}
            canSearchGuests={allowed('guest.guest.read')}
            canReadFloors={allowed('property.floor.read')}
            canReadStatuses={allowed('property.room_status.read')}
            canReadRoomTypes={allowed('property.room_type.read')}
            canReadPolicies={allowed('configuration.business_policy.read')}
            onNavigationState={setNavigation}
            onCreated={walkInCreated}
          />
        ),
      };
    case 'manual-search':
      return {
        title: translateUi('Nhập tay'),
        tab: 'booking',
        page: canSearchBookings && (
          <BookedArrivalSearchPage
            dependencies={d}
            timeZone={timeZone}
            canReadRoomTypes={allowed('property.room_type.read')}
            onBooking={(id, bookingRoomId) => {
              setPendingGroupCode(null);
              setArrivalBookingId(id);
              setArrivalPeople({ code: null, ids: [] });
              push({ name: 'manual-check-in', id, bookingRoomId });
            }}
            onNew={() => push({ name: 'manual-walk-in', roomId: route.roomId })}
          />
        ),
      };
    case 'manual-walk-in':
      return {
        title: translateUi('Nhập tay'),
        tab: 'booking',
        page: canManual && (
          <ManualWalkInPage
            successHeadingInShell
            canReadRooms={allowed('property.room.read')}
            canWaiveEarlySurcharge={allowed('billing.folio.read')}
            dependencies={d}
            timeZone={timeZone}
            initialRoomId={route.roomId}
            canReadFloors={allowed('property.floor.read')}
            canReadStatuses={allowed('property.room_status.read')}
            canReadRoomTypes={allowed('property.room_type.read')}
            canReadPolicies={allowed('configuration.business_policy.read')}
            onNavigationState={setNavigation}
            onTitleChange={reportTitle}
            onBackChange={reportBack}
            onCreated={walkInCreated}
          />
        ),
      };
    case 'check-in':
      return {
        title: translateUi('Nhận phòng'),
        tab: 'booking',
        page: canCheckIn && pendingGroupCode && (
          <CheckInPage
            successHeadingInShell
            dependencies={d}
            timeZone={timeZone}
            bookingId={route.id}
            bookingRoomId={route.bookingRoomId}
            groupCode={pendingGroupCode}
            initialPeople={arrivalPeople.code === pendingGroupCode ? arrivalPeople.ids : []}
            canReadGroups={allowed('guest.checkin_group.read')}
            canReadIdentities={allowed('guest.identity.read')}
            canWaiveEarlySurcharge={allowed('billing.folio.read')}
            canReadRoomTypes={allowed('property.room_type.read')}
            process={process}
            onNavigationState={setNavigation}
            onDone={checkInDone(route.id)}
          />
        ),
      };
    case 'manual-check-in':
      return {
        title: translateUi('Nhập tay'),
        tab: 'booking',
        page: canCheckIn && (
          <CheckInPage
            successHeadingInShell
            dependencies={d}
            timeZone={timeZone}
            bookingId={route.id}
            bookingRoomId={route.bookingRoomId}
            groupCode={null}
            canReadGroups={false}
            canReadIdentities={false}
            canWaiveEarlySurcharge={allowed('billing.folio.read')}
            canReadRoomTypes={allowed('property.room_type.read')}
            process={process}
            onNavigationState={setNavigation}
            onDone={checkInDone(route.id)}
          />
        ),
      };
    case 'stay-detail':
      return {
        title: translateUi('Chi tiết lưu trú'),
        tab: 'reservation',
        page: allowed('reservation.reservation.read') && (
          <StayDetailPage
            dependencies={d}
            reservationId={route.id}
            access={access}
            timeZone={timeZone}
            onNavigationState={setNavigation}
          />
        ),
      };
    default:
      return null;
  }
}
