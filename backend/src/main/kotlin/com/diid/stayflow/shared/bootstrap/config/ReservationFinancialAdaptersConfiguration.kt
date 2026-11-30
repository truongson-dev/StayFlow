package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.billing.adapter.outbound.crosscontext.EinvoiceBillingProtectionAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.InventoryBillingPendingServicesAdapter
import com.diid.stayflow.billing.application.port.inbound.ReadFolioFinancialScopeUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingInvoiceProtection
import com.diid.stayflow.billing.application.port.outbound.BillingPendingServices
import com.diid.stayflow.booking.adapter.outbound.crosscontext.EinvoiceReservationCheckoutAdapter
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.BillingEinvoiceFinancialScopesAdapter
import com.diid.stayflow.einvoice.application.port.inbound.QueueReservationCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadFinancialInvoiceLocksUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceAccountReadinessUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ReservationFinancialAdaptersConfiguration {
    @Bean fun billingPendingServices(reader: ReadServiceAccountReadinessUseCase): BillingPendingServices =
        InventoryBillingPendingServicesAdapter(reader)

    @Bean fun einvoiceFinancialScopes(reader: ReadFolioFinancialScopeUseCase): EinvoiceFinancialScopes =
        BillingEinvoiceFinancialScopesAdapter(reader)

    @Bean fun billingInvoiceProtection(reader: ReadFinancialInvoiceLocksUseCase): BillingInvoiceProtection =
        EinvoiceBillingProtectionAdapter(reader)

    @Bean fun reservationCheckoutInvoices(queue: QueueReservationCheckoutDraftUseCase): ReservationCheckoutInvoices =
        EinvoiceReservationCheckoutAdapter(queue)
}
