package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.analytic.application.port.inbound.ListProcessMapsUseCase
import com.diid.stayflow.audit.application.port.inbound.ReadAuditUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadReservationFolioUseCase
import com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.ListManagedReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadAvailabilityUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadManagedReservationUseCase
import com.diid.stayflow.chatbot.adapter.outbound.crosscontext.AdditionalChatTools
import com.diid.stayflow.chatbot.adapter.outbound.crosscontext.BusinessChatTools
import com.diid.stayflow.chatbot.adapter.outbound.crosscontext.ChatAccessAdapter
import com.diid.stayflow.chatbot.adapter.outbound.knowledge.HelpDocsChatTools
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.port.outbound.ChatReadTools
import com.diid.stayflow.einvoice.application.port.inbound.ListEinvoicesUseCase
import com.diid.stayflow.finance.application.port.inbound.ListCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.ListDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeDebtsUseCase
import com.diid.stayflow.guest.application.port.inbound.ListGuestsUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListDocumentsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListServiceOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListRoomTypeRatesUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListSeasonsUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListVouchersUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ListReportsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDashboardUseCase
import com.diid.stayflow.reporting.application.port.inbound.RunReportUseCase
import com.diid.stayflow.staff.application.port.inbound.ListOnDutyStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffActivitiesUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffUseCase
import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["stayflow.chatbot.enabled"], havingValue = "true")
class ChatbotAdaptersConfiguration {
    @Bean fun chatAccess(
        identity: ReadCurrentIdentityUseCase,
        authorization: AuthorizeActionUseCase,
    ): ChatAccess = ChatAccessAdapter(identity, authorization)

    @Bean @org.springframework.context.annotation.Primary
    fun chatTools(
        access: ChatAccess,
        mapper: ObjectMapper,
        clock: Clock,
        staff: ListStaffUseCase,
        onDuty: ListOnDutyStaffUseCase,
        rooms: ReadRoomAvailabilityFactsUseCase,
        property: ReadAccommodationPmsModeUseCase,
        dashboard: ReadDashboardUseCase,
        catalog: ListReportsUseCase,
        reports: RunReportUseCase,
        stock: ReadStockFactsUseCase,
        bookings: ListBookingsUseCase,
        booking: ReadBookingUseCase,
        stays: ListManagedReservationsUseCase,
        tasks: ListTasksUseCase,
        cash: SummarizeCashEntriesUseCase,
        debts: ListDebtsUseCase,
        debtSummary: SummarizeDebtsUseCase,
        folio: ReadFolioUseCase,
        stayFolio: ReadReservationFolioUseCase,
        additional: AdditionalChatTools,
        help: HelpDocsChatTools,
        identity: ReadCurrentIdentityUseCase,
        accommodation: ReadAccommodationContextUseCase,
    ): ChatReadTools =
        BusinessChatTools(
            access,
            mapper,
            clock,
            staff,
            onDuty,
            rooms,
            property,
            dashboard,
            catalog,
            reports,
            stock,
            bookings,
            booking,
            stays,
            tasks,
            cash,
            debts,
            debtSummary,
            folio,
            stayFolio,
            additional,
            help,
            identity,
            accommodation,
        )

    @Bean fun additionalChatTools(
        access: ChatAccess,
        mapper: ObjectMapper,
        clock: Clock,
        property: ReadAccommodationPmsModeUseCase,
        rooms: ReadRoomAvailabilityFactsUseCase,
        availability: ReadAvailabilityUseCase,
        stay: ReadManagedReservationUseCase,
        activities: ListStaffActivitiesUseCase,
        staff: ListStaffUseCase,
        task: ReadTaskUseCase,
        cash: ListCashEntriesUseCase,
        debts: SummarizeDebtsUseCase,
        documents: ListDocumentsUseCase,
        document: ReadDocumentUseCase,
        orders: ListServiceOrdersUseCase,
        order: ReadServiceOrderUseCase,
        guests: ListGuestsUseCase,
        guest: ReadGuestUseCase,
        rates: ListRoomTypeRatesUseCase,
        seasons: ListSeasonsUseCase,
        vouchers: ListVouchersUseCase,
        processes: ListProcessMapsUseCase,
        audit: ReadAuditUseCase,
        invoices: ListEinvoicesUseCase,
    ) = AdditionalChatTools(
        access,
        mapper,
        clock,
        property,
        rooms,
        availability,
        stay,
        activities,
        staff,
        task,
        cash,
        debts,
        documents,
        document,
        orders,
        order,
        guests,
        guest,
        rates,
        seasons,
        vouchers,
        processes,
        audit,
        invoices,
    )
}
