package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadPostedRevenueFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingAttentionFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOverdueStayFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationHistoryCoverageUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayArrivalFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayRevenueFactsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashHourFactsUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadDebtFactsUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadStayGuestFactsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceSalesFactsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.pricing.application.port.inbound.ReadVoucherUsageFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomOutOfOrderFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.AuthenticationReportingIdentityAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.AuthorizationReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.BillingReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.BookingReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.EinvoiceReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.FinanceReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.GuestReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.InventoryReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.PricingReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.PropertyReportingAccommodationsAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.PropertyReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.ReservationReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.StaffReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.StayArrivalsReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.StayGuestsReportingAdapter
import com.diid.stayflow.reporting.adapter.outbound.crosscontext.TaskReportingAdapter
import com.diid.stayflow.reporting.application.port.outbound.ReportingAccommodations
import com.diid.stayflow.reporting.application.port.outbound.ReportingAuthorization
import com.diid.stayflow.reporting.application.port.outbound.ReportingBilling
import com.diid.stayflow.reporting.application.port.outbound.ReportingBookings
import com.diid.stayflow.reporting.application.port.outbound.ReportingEinvoices
import com.diid.stayflow.reporting.application.port.outbound.ReportingFinance
import com.diid.stayflow.reporting.application.port.outbound.ReportingGuests
import com.diid.stayflow.reporting.application.port.outbound.ReportingIdentity
import com.diid.stayflow.reporting.application.port.outbound.ReportingInventory
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.application.port.outbound.ReportingStaff
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayArrivals
import com.diid.stayflow.reporting.application.port.outbound.ReportingStayGuests
import com.diid.stayflow.reporting.application.port.outbound.ReportingStays
import com.diid.stayflow.reporting.application.port.outbound.ReportingTasks
import com.diid.stayflow.reporting.application.port.outbound.ReportingVouchers
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.task.application.port.inbound.ReadOpenTaskFactsUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ReportingAdaptersConfiguration {
    @Bean fun reportingIdentity(identities: ReadCurrentIdentityUseCase): ReportingIdentity =
        AuthenticationReportingIdentityAdapter(
            identities,
        )

    @Bean fun reportingAuthorization(authorize: AuthorizeActionUseCase): ReportingAuthorization = AuthorizationReportingAdapter(authorize)

    @Bean fun reportingAccommodations(accommodations: ReadAccommodationPmsModeUseCase): ReportingAccommodations =
        PropertyReportingAccommodationsAdapter(accommodations)

    @Bean fun reportingProperty(
        rooms: ReadRoomAvailabilityFactsUseCase,
        roomTypes: ReadRoomTypeFactsUseCase,
        outOfOrder: ReadRoomOutOfOrderFactsUseCase,
    ): ReportingProperty = PropertyReportingAdapter(rooms, roomTypes, outOfOrder)

    @Bean fun reportingBookings(
        occupancy: ReadOccupancyFactsUseCase,
        roomTypeOccupancy: ReadRoomTypeOccupancyFactsUseCase,
        bookings: ReadBookingFactsUseCase,
        roomBookings: ReadRoomBookingFactsUseCase,
        stayRevenue: ReadStayRevenueFactsUseCase,
        overdueStays: ReadOverdueStayFactsUseCase,
        reservations: ReadReservationRevenueAccountsUseCase,
        history: ReadReservationHistoryCoverageUseCase,
        attention: ReadBookingAttentionFactsUseCase,
    ): ReportingBookings =
        BookingReportingAdapter(
            occupancy,
            roomTypeOccupancy,
            bookings,
            roomBookings,
            stayRevenue,
            overdueStays,
            reservations,
            history,
            attention,
        )

    @Bean fun reportingBilling(posted: ReadPostedRevenueFactsUseCase): ReportingBilling = BillingReportingAdapter(posted)

    @Bean fun reportingFinance(
        cash: ReadCashFactsUseCase,
        hours: ReadCashHourFactsUseCase,
        debts: ReadDebtFactsUseCase,
    ): ReportingFinance = FinanceReportingAdapter(cash, hours, debts)

    @Bean fun reportingInventory(
        stock: ReadStockFactsUseCase,
        sales: ReadServiceSalesFactsUseCase,
    ): ReportingInventory = InventoryReportingAdapter(stock, sales)

    @Bean fun reportingGuests(summaries: ReadGuestSummariesUseCase): ReportingGuests = GuestReportingAdapter(summaries)

    @Bean fun reportingVouchers(usage: ReadVoucherUsageFactsUseCase): ReportingVouchers = PricingReportingAdapter(usage)

    @Bean fun reportingEinvoices(facts: ReadEinvoiceFactsUseCase): ReportingEinvoices = EinvoiceReportingAdapter(facts)

    @Bean fun reportingTasks(openTasks: ReadOpenTaskFactsUseCase): ReportingTasks = TaskReportingAdapter(openTasks)

    @Bean fun reportingStaff(staff: ReadStaffIdentityContextUseCase): ReportingStaff = StaffReportingAdapter(staff)

    @Bean fun reportingStays(windows: ReadRoomStayWindowsUseCase): ReportingStays = ReservationReportingAdapter(windows)

    @Bean fun reportingStayArrivals(arrivals: ReadStayArrivalFactsUseCase): ReportingStayArrivals = StayArrivalsReportingAdapter(arrivals)

    @Bean fun reportingStayGuests(guests: ReadStayGuestFactsUseCase): ReportingStayGuests = StayGuestsReportingAdapter(guests)
}
