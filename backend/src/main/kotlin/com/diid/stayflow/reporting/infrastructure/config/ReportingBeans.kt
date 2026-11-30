package com.diid.stayflow.reporting.infrastructure.config

import com.diid.stayflow.reporting.adapter.outbound.transaction.SpringReportingUnitOfWork
import com.diid.stayflow.reporting.adapter.outbound.xlsx.PoiReportWorkbook
import com.diid.stayflow.reporting.application.port.inbound.ExportReportUseCase
import com.diid.stayflow.reporting.application.port.inbound.ListReportsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadCashAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDashboardUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDemandAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadGuestAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadNightAuditUseCase
import com.diid.stayflow.reporting.application.port.inbound.RunReportUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportWorkbook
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
import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import com.diid.stayflow.reporting.application.port.outbound.ReportingVouchers
import com.diid.stayflow.reporting.application.service.ExportReportService
import com.diid.stayflow.reporting.application.service.ListReportsService
import com.diid.stayflow.reporting.application.service.ReadCashAnalyticsService
import com.diid.stayflow.reporting.application.service.ReadDashboardService
import com.diid.stayflow.reporting.application.service.ReadDemandAnalyticsService
import com.diid.stayflow.reporting.application.service.ReadGuestAnalyticsService
import com.diid.stayflow.reporting.application.service.ReadNightAuditService
import com.diid.stayflow.reporting.application.service.ReportRunner
import com.diid.stayflow.reporting.application.service.ReportingAccess
import com.diid.stayflow.reporting.application.service.RunReportService
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ReportingBeans {
    @Bean fun reportingUnitOfWork(manager: PlatformTransactionManager): ReportingUnitOfWork = SpringReportingUnitOfWork(manager)

    @Bean fun reportWorkbook(): ReportWorkbook = PoiReportWorkbook()

    @Bean fun reportingAccess(
        identity: ReportingIdentity,
        authorization: ReportingAuthorization,
        accommodations: ReportingAccommodations,
        clock: Clock,
    ) = ReportingAccess(identity, authorization, accommodations, clock)

    @Bean fun reportRunner(
        billing: ReportingBilling,
        bookings: ReportingBookings,
        finance: ReportingFinance,
        inventory: ReportingInventory,
        property: ReportingProperty,
        guests: ReportingGuests,
        vouchers: ReportingVouchers,
        einvoices: ReportingEinvoices,
        staff: ReportingStaff,
    ) = ReportRunner(billing, bookings, finance, inventory, property, guests, vouchers, einvoices, staff)

    @Bean fun listReports(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
    ): ListReportsUseCase = ListReportsService(work, access)

    @Bean fun runReport(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        runner: ReportRunner,
    ): RunReportUseCase = RunReportService(work, access, runner)

    @Bean fun exportReport(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        runner: ReportRunner,
        workbook: ReportWorkbook,
    ): ExportReportUseCase = ExportReportService(work, access, runner, workbook)

    @Bean fun readDashboard(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        runner: ReportRunner,
        bookings: ReportingBookings,
        property: ReportingProperty,
        tasks: ReportingTasks,
        finance: ReportingFinance,
        inventory: ReportingInventory,
    ): ReadDashboardUseCase = ReadDashboardService(work, access, runner, bookings, property, tasks, finance, inventory)

    @Bean fun readNightAudit(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        runner: ReportRunner,
        bookings: ReportingBookings,
        property: ReportingProperty,
        stays: ReportingStays,
        tasks: ReportingTasks,
        finance: ReportingFinance,
        einvoices: ReportingEinvoices,
    ): ReadNightAuditUseCase = ReadNightAuditService(work, access, runner, bookings, property, stays, tasks, finance, einvoices)

    @Bean fun readGuestAnalytics(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        arrivals: ReportingStayArrivals,
        guests: ReportingStayGuests,
    ): ReadGuestAnalyticsUseCase = ReadGuestAnalyticsService(work, access, arrivals, guests)

    @Bean fun readCashAnalytics(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        finance: ReportingFinance,
    ): ReadCashAnalyticsUseCase = ReadCashAnalyticsService(work, access, finance)

    @Bean fun readDemandAnalytics(
        work: ReportingUnitOfWork,
        access: ReportingAccess,
        runner: ReportRunner,
        arrivals: ReportingStayArrivals,
        bookings: ReportingBookings,
        property: ReportingProperty,
    ): ReadDemandAnalyticsUseCase = ReadDemandAnalyticsService(work, access, runner, arrivals, bookings, property)
}
