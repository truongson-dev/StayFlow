import { reservationIdFromPath } from '../config/reservation-navigation';
import { HotelReservationsPage, type ReservationStatusFilter } from '@/pages/hotel-reservations';
import { bookingIdFromPath } from '../config/business-day-navigation';
import type { BusinessDayIssue } from '@repo/entities/business-day';
import type { HttpClient } from '@repo/shared/api';
import type { CheckOutProcessPort } from '@repo/features/check-out-process';
import type { BookingAttention } from '@repo/entities/booking';
import { HotelDashboardPage } from '@/pages/hotel-dashboard';
import { HotelBookingsPage } from '@/pages/hotel-bookings';
import { HotelPricingPage } from '@/pages/hotel-pricing';
import { HotelAuditPage } from '@/pages/hotel-audit';
import { HotelReportsPage } from '@/pages/hotel-reports';
import { HotelAnalyticsPage } from '@/pages/hotel-analytics';
import { HotelGuestsPage } from '@/pages/hotel-guests';

/**
 * Hotel operations screens shared by the Owner and Staff. The app passes the hotel, its business time zone and
 * `can`, which answers from hotel permission codes (the Owner holds all of them); pages never see a role.
 */
export function HotelWorkspace({
  path,
  client,
  sessionScope,
  accommodationId,
  timeZone,
  can,
  onNavigate,
  onCloseBooking,
  issueAction,
  onOpenReservation,
  onCloseReservation,
  onOpenBooking,
  onOpenInventory,
  onOpenInvoices,
  reservationStatus,
  bookingAttention,
  lowStockReportDate,
  reservationTab,
  nativePms = false,
  nativePmsKnown = true,
  timeZoneKnown = true,
  taskConsole = false,
  getScope,
  checkoutStaffId,
  processSteps,
}: {
  path: string;
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone: string;
  can: (permission: string) => boolean;
  onNavigate: (path: string) => void;
  onCloseBooking?: () => void;
  issueAction?: (issue: BusinessDayIssue) => { label: string; onPress: () => void } | undefined;
  onOpenReservation: (id: string, tab?: 'account' | 'services') => void;
  onCloseReservation: () => void;
  onOpenBooking: (id: string) => void;
  onOpenInventory?: () => void;
  onOpenInvoices?: () => void;
  reservationStatus: ReservationStatusFilter;
  bookingAttention?: BookingAttention;
  lowStockReportDate?: string;
  reservationTab: 'stay' | 'account' | 'services';
  nativePms?: boolean;
  nativePmsKnown?: boolean;
  timeZoneKnown?: boolean;
  /** Whether this person may open the Console task workspace; the dashboard only links where they can land. */
  taskConsole?: boolean;
  getScope: () => string | null;
  checkoutStaffId?: string;
  /** Where the checkout dialogs report their moments to the BPMN process log. */
  processSteps: CheckOutProcessPort;
}) {
  const props = { client, sessionScope, accommodationId, timeZone, can, checkoutStaffId };
  if (path.startsWith('/hotel/reservations'))
    return (
      <HotelReservationsPage
        {...props}
        getScope={getScope}
        processSteps={processSteps}
        timeZoneKnown={timeZoneKnown}
        nativePms={nativePms}
        nativePmsKnown={nativePmsKnown}
        initialReservationId={reservationIdFromPath(path)}
        initialDetailTab={reservationTab}
        initialStatus={reservationStatus}
        onOpenReservation={onOpenReservation}
        onCloseReservation={onCloseReservation}
        onOpenBooking={onOpenBooking}
        onOpenInventory={onOpenInventory}
        onOpenInvoices={onOpenInvoices}
      />
    );
  if (path === '/hotel/audit') return <HotelAuditPage {...props} />;
  if (path.startsWith('/hotel/dashboard'))
    return <HotelDashboardPage {...props} nativePms={nativePms} taskConsole={taskConsole} onNavigate={onNavigate} />;
  if (path.startsWith('/hotel/bookings'))
    return (
      <HotelBookingsPage
        {...props}
        attention={bookingAttention}
        onAttentionChange={(state) =>
          onNavigate(
            state
              ? `/hotel/bookings?${new URLSearchParams({
                  attention: state === 'RESERVED' ? 'reserved' : 'arriving',
                  accommodationId,
                })}`
              : '/hotel/bookings',
          )
        }
        processSteps={processSteps}
        initialBookingId={bookingIdFromPath(path)}
        onCloseBooking={onCloseBooking}
        managedStays={nativePms || !nativePmsKnown}
        onOpenReservation={
          (nativePms || !nativePmsKnown) && can('reservation.reservation.read') ? onOpenReservation : undefined
        }
      />
    );
  if (path.startsWith('/hotel/pricing')) return <HotelPricingPage {...props} />;
  if (path.startsWith('/hotel/reports'))
    return (
      <HotelReportsPage
        {...props}
        lowStockDate={lowStockReportDate}
        onClearAttention={() => onNavigate('/hotel/reports')}
        issueAction={issueAction}
        onOpenReservation={can('reservation.reservation.read') ? onOpenReservation : undefined}
        onOpenBooking={can('booking.booking.read') ? onOpenBooking : undefined}
        initialTab={path.endsWith('/closing') ? 'closing' : path.endsWith('/audit') ? 'audit' : 'reports'}
        onTabChange={(tab) => onNavigate(tab === 'reports' ? '/hotel/reports' : `/hotel/reports/${tab}`)}
      />
    );
  if (path === '/hotel/analytics') return <HotelAnalyticsPage {...props} nativePms={nativePms} />;
  if (path.startsWith('/hotel/guests'))
    return (
      <HotelGuestsPage
        {...props}
        managedStays={nativePms || !nativePmsKnown}
        onOpenReservation={
          (nativePms || !nativePmsKnown) && can('reservation.reservation.read') ? onOpenReservation : undefined
        }
      />
    );
  return null;
}
