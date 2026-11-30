package com.diid.stayflow.billing.infrastructure.config

import com.diid.stayflow.billing.application.port.inbound.ReadFolioFinancialScopeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceReservationCheckoutExtrasUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingInvoiceProtection
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.application.service.BillingAccess
import com.diid.stayflow.billing.application.service.FolioInvoiceProtection
import com.diid.stayflow.billing.application.service.FolioLedger
import com.diid.stayflow.billing.application.service.ReadFolioFinancialScopeService
import com.diid.stayflow.billing.application.service.ReplaceReservationCheckoutExtrasService
import com.diid.stayflow.billing.application.service.ReservationFolios
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import com.diid.stayflow.billing.domain.service.FolioFinancialScopes
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ReservationFinancialScopeConfiguration {
    @Bean fun folioFinancialScopes() = FolioFinancialScopes()

    @Bean fun folioInvoiceProtection(
        locks: BillingLocks,
        invoices: BillingInvoiceProtection,
        scopes: FolioFinancialScopes,
    ) = FolioInvoiceProtection(locks, invoices, scopes)

    @Bean fun readFolioFinancialScope(
        work: BillingUnitOfWork,
        access: BillingAccess,
        ledger: FolioLedger,
        accounts: ReservationFolios,
        members: ReservationFolioRepository,
        stays: BillingStays,
        protection: FolioInvoiceProtection,
    ): ReadFolioFinancialScopeUseCase = ReadFolioFinancialScopeService(work, access, ledger, accounts, members, stays, protection)

    @Bean fun replaceReservationCheckoutExtras(
        work: BillingUnitOfWork,
        access: BillingAccess,
        accounts: ReservationFolios,
        folios: FolioRepository,
        stays: BillingStays,
        vat: BillingVatRates,
    ): ReplaceReservationCheckoutExtrasUseCase = ReplaceReservationCheckoutExtrasService(work, access, accounts, folios, stays, vat)
}
