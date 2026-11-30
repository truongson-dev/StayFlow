import type { ReactElement } from 'react';
import { isNativePmsMode } from '@repo/entities/property';
import { HotelEinvoicesPage } from '@/pages/hotel-einvoices';
import { HotelFinancePage } from '@/pages/hotel-finance';
import { HotelTasksPage } from '@/pages/hotel-tasks';
import { HotelInventoryPage } from '@/pages/hotel-inventory';
import { businessDayIssueDestination } from '../config/business-day-navigation';
import { cashShiftIdFromPath, cashShiftPath, cashShiftsPath, debtIdFromPath } from '../config/finance-navigation';
import { reservationStatusFromSearch } from '../config/reservation-navigation';
import {
  dashboardAttentionFromSearch,
  taskAttentionPage,
  taskAttentionPath,
  taskListPresetFromSearch,
} from '../config/dashboard-attention-navigation';
import { canOpenTaskConsole } from '../config/navigation';
import { mustStartShift } from '../config/work-shift-notice';
import { HotelWorkspace } from './hotel-workspace';
import type { WorkspaceScreenContext } from './workspace-screen-context';

/**
 * Hotel operations of an Owner or Staff: the PMS back office (finance, inventory, e-invoices) and every other
 * `/hotel/` screen. Returns null when `path` is none of them.
 */
export function hotelOperationsScreen({
  runtime,
  sessionScope,
  identity,
  access,
  path,
  searchParams,
  navigate,
  deps,
  can,
  hotelTimeZone,
  backOffice,
  operationsHotelId,
  records,
}: WorkspaceScreenContext): ReactElement | null {
  const { staff, operationAccess, duty, accommodation, hotelAdministrator, navigation } = access;
  const attention = dashboardAttentionFromSearch(path, searchParams, operationsHotelId ?? '');
  const taskPreset = taskListPresetFromSearch(searchParams, operationsHotelId ?? '');
  const taskPage = taskAttentionPage(searchParams);
  const taskHotel = operationsHotelId ?? '';
  return operationsHotelId && path === '/hotel/tasks' ? (
    <HotelTasksPage
      key={operationsHotelId}
      {...deps}
      accommodationId={operationsHotelId}
      timeZone={hotelTimeZone}
      can={can}
      filters={taskPreset}
      page={taskPage}
      taskId={searchParams?.getAll('taskId').length === 1 ? searchParams.get('taskId') || undefined : undefined}
      onPage={(page) => navigate(taskAttentionPath(taskHotel, taskPreset, page))}
      onOpen={(id) => navigate(taskAttentionPath(taskHotel, taskPreset, taskPage, id))}
      onClose={() => navigate(taskAttentionPath(taskHotel, taskPreset, taskPage))}
      onFilters={(filters) => navigate(taskAttentionPath(taskHotel, filters))}
    />
  ) : backOffice && path.startsWith('/hotel/finance') ? (
    <HotelFinancePage
      key={backOffice.id}
      {...deps}
      accommodation={backOffice}
      can={can}
      unsettledOnly={attention?.kind === 'debt'}
      onClearAttention={() => navigate('/hotel/finance/debts')}
      initialTab={
        cashShiftIdFromPath(path) || path.endsWith('/cash-shifts')
          ? 'cash-shifts'
          : debtIdFromPath(path) || path.endsWith('/debts')
            ? 'debts'
            : undefined
      }
      debtId={debtIdFromPath(path)}
      cashShiftId={cashShiftIdFromPath(path)}
      onCloseCashShift={() => navigate(cashShiftsPath(backOffice.id))}
      onOpenCashShift={(id) => navigate(cashShiftPath(id, backOffice.id))}
    />
  ) : backOffice && path === '/hotel/inventory' ? (
    <HotelInventoryPage
      key={backOffice.id}
      {...deps}
      accommodation={backOffice}
      can={can}
      lowStockDate={attention?.kind === 'stock' ? attention.date : undefined}
      onOpenHistoricalStock={
        attention?.kind === 'stock' && can('reporting.report.read') && attention.date
          ? () =>
              navigate(
                '/hotel/reports?' +
                  new URLSearchParams({ attention: 'low-stock', accommodationId: backOffice.id, date: attention.date }),
              )
          : undefined
      }
      onClearAttention={() => navigate('/hotel/inventory')}
      offDuty={mustStartShift(operationAccess, duty.isPending || duty.isError ? undefined : duty.onDuty)}
    />
  ) : backOffice && path === '/hotel/einvoices' ? (
    <HotelEinvoicesPage
      key={backOffice.id}
      {...deps}
      accommodation={backOffice}
      can={can}
      onOpenBooking={can('booking.booking.read') ? records.openBooking : undefined}
    />
  ) : (identity.type === 'OWNER' || staff) && operationsHotelId && path.startsWith('/hotel/') ? (
    <HotelWorkspace
      checkoutStaffId={staff ? identity.id : undefined}
      key={operationsHotelId}
      path={path}
      client={runtime.client}
      sessionScope={sessionScope}
      accommodationId={operationsHotelId}
      timeZone={hotelTimeZone}
      can={can}
      onNavigate={navigate}
      getScope={runtime.getScope}
      processSteps={runtime.processSteps(sessionScope)}
      timeZoneKnown={!!accommodation?.timeZone}
      nativePms={isNativePmsMode(accommodation)}
      nativePmsKnown={!!accommodation}
      taskConsole={canOpenTaskConsole(identity.type, operationAccess?.roleCodes)}
      reservationStatus={reservationStatusFromSearch(searchParams?.get('status'))}
      bookingAttention={attention?.kind === 'booking' ? attention.state : undefined}
      lowStockReportDate={attention?.kind === 'stock-report' ? attention.date : undefined}
      reservationTab={
        searchParams?.get('tab') === 'services' && can('inventory.service_order.read')
          ? 'services'
          : searchParams?.get('tab') === 'account' && can('billing.folio.read')
            ? 'account'
            : 'stay'
      }
      onOpenReservation={records.openReservation}
      onOpenBooking={records.openBooking}
      onOpenInventory={can('inventory.service_order.read') ? () => navigate('/hotel/inventory') : undefined}
      onOpenInvoices={can('einvoice.invoice.read') ? () => navigate('/hotel/einvoices') : undefined}
      onCloseReservation={records.closeReservation}
      onCloseBooking={records.closeBooking}
      issueAction={(issue) => {
        const destination = businessDayIssueDestination(issue, can, hotelAdministrator);
        if (
          !destination ||
          !navigation.some((item) => destination === item.path || destination.startsWith(item.path + '/'))
        )
          return undefined;
        return {
          label:
            issue.kind === 'cashShift'
              ? 'Mở ca thu ngân'
              : issue.kind === 'roomOccupancy'
                ? 'Mở Phòng'
                : 'Mở đặt phòng',
          onPress: () => {
            if (issue.kind === 'arrivals' || issue.kind === 'departures') records.rememberBookingReturn(path);
            navigate(destination);
          },
        };
      }}
    />
  ) : null;
}
