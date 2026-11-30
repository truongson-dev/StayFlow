package com.diid.stayflow.einvoice.infrastructure.config

import com.diid.stayflow.einvoice.adapter.outbound.persistence.JdbcReservationInvoiceQueue
import com.diid.stayflow.einvoice.application.port.inbound.ProcessReservationCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.QueueReservationCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadFinancialInvoiceLocksUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceQueue
import com.diid.stayflow.einvoice.application.service.EinvoiceAccess
import com.diid.stayflow.einvoice.application.service.EinvoiceDrafts
import com.diid.stayflow.einvoice.application.service.ProcessReservationCheckoutDraftsService
import com.diid.stayflow.einvoice.application.service.QueueReservationCheckoutDraftService
import com.diid.stayflow.einvoice.application.service.ReadFinancialInvoiceLocksService
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ReservationEinvoiceConfiguration {
    @Bean fun reservationInvoiceQueue(jdbc: JdbcTemplate): ReservationInvoiceQueue = JdbcReservationInvoiceQueue(jdbc)

    @Bean fun queueReservationCheckoutDraft(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        scopes: EinvoiceFinancialScopes,
        queue: ReservationInvoiceQueue,
        policies: EinvoicePolicies,
        clock: Clock,
    ): QueueReservationCheckoutDraftUseCase = QueueReservationCheckoutDraftService(work, access, scopes, queue, policies, clock)

    @Bean fun processReservationCheckoutDrafts(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        scopes: EinvoiceFinancialScopes,
        queue: ReservationInvoiceQueue,
        drafts: EinvoiceDrafts,
        clock: Clock,
    ): ProcessReservationCheckoutDraftsUseCase = ProcessReservationCheckoutDraftsService(work, access, scopes, queue, drafts, clock)

    @Bean fun readFinancialInvoiceLocks(
        work: EinvoiceUnitOfWork,
        access: EinvoiceAccess,
        invoices: EinvoiceRepository,
    ): ReadFinancialInvoiceLocksUseCase = ReadFinancialInvoiceLocksService(work, access, invoices)
}
