import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { ScrollView } from 'react-native';
import { accommodationTimeZone, type Accommodation } from '@repo/entities/property';
import { reservationByCodeQueryOptions, reservationKeys } from '@repo/entities/reservation';
import type { HttpClient } from '@repo/shared/api';
import { RegisterReservationPage, ReservationDetailPage, ReservationsPage } from '../../pages/reservations';
import { ScanCheckinPage } from '../../pages/scan-checkin';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceDependencies } from './workspace-context';
import type { WorkspaceRights } from './workspace-rights';
import type { Screen } from './workspace-screen';

/** Guest check-in by scan, the stay lookup, manual stay registration and a stay's detail. */
export function ReservationScreens({
  screen,
  runtime,
  client,
  scope,
  accommodationId,
  dependencies,
  accommodation,
  rights: {
    canScanCheckin,
    canRegister,
    canReadReservations,
    canUpdateReservations,
    canGenerateQr,
    canReadRooms,
    nativePms,
  },
  foreground,
  scroll,
  open,
  setScreens,
}: {
  screen: Screen;
  runtime: PlatformRuntime;
  client: HttpClient;
  scope: string;
  accommodationId: string;
  dependencies: WorkspaceDependencies;
  accommodation: Accommodation | undefined;
  rights: WorkspaceRights;
  foreground: boolean;
  scroll: RefObject<ScrollView | null>;
  open: (next: Screen) => void;
  setScreens: Dispatch<SetStateAction<Screen[]>>;
}) {
  function openReservationCode(code: string) {
    open({
      name: 'opening',
      title: { key: 'Chi tiết lưu trú' },
      variant: 'detail',
      resolve: async (signal) => {
        const stay = await runtime.queryClient.fetchQuery({
          ...reservationByCodeQueryOptions(client, scope, accommodationId, code),
          staleTime: 0,
          retry: false,
        });
        if (signal.aborted || runtime.getSessionScope() !== scope) throw new Error('Navigation cancelled');
        runtime.queryClient.setQueryData(reservationKeys.detail(scope, accommodationId, stay.id), stay);
        return { name: 'reservation', id: stay.id };
      },
    });
  }
  return (
    <>
      {screen.name === 'scan-checkin' && canScanCheckin && (
        <ScanCheckinPage dependencies={dependencies} active={foreground} />
      )}
      {screen.name === 'reservations' && (
        <ReservationsPage
          onRegister={canRegister ? () => open({ name: 'register-reservation' }) : undefined}
          onLookup={canReadReservations ? openReservationCode : undefined}
        />
      )}
      {screen.name === 'register-reservation' && canRegister && (
        <RegisterReservationPage
          onPageChange={() => scroll.current?.scrollTo({ y: 0, animated: false })}
          dependencies={dependencies}
          canReadRooms={canReadRooms}
          timeZone={accommodationTimeZone(accommodation)}
          onOpen={
            canReadReservations
              ? (id) => setScreens((previous) => [...previous.slice(0, -1), { name: 'reservation', id }])
              : undefined
          }
        />
      )}
      {screen.name === 'reservation' && canReadReservations && (
        <ReservationDetailPage
          key={screen.id}
          dependencies={{ ...dependencies, reservationId: screen.id }}
          canUpdate={canUpdateReservations}
          canClose={!nativePms}
          canGenerateQr={canGenerateQr}
          canReadRooms={canReadRooms}
          timeZone={accommodationTimeZone(accommodation)}
        />
      )}
    </>
  );
}
