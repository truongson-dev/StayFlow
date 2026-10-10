package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.QueueCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftQueue
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import java.time.Clock

class QueueCheckoutDraftService(
    private val work: EinvoiceUnitOfWork,
    private val queue: CheckoutDraftQueue,
    private val clock: Clock,
    private val policies: EinvoicePolicies,
) : QueueCheckoutDraftUseCase {
    override fun execute(command: CreateCheckoutDraftCommand) {
        work.execute {
            val settings = policies.read(command.accommodationId)
            val vat = CheckoutDraftVat(settings.vatPercent.takeIf { settings.vatEnabled })
            queue.enqueue(command.copy(capturedVat = vat), clock.instant())
        }
    }
}
