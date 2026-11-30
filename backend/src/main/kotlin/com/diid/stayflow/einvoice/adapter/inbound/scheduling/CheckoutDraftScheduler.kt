package com.diid.stayflow.einvoice.adapter.inbound.scheduling

import com.diid.stayflow.einvoice.application.port.inbound.ProcessCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ProcessReservationCheckoutDraftsUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@ConditionalOnProperty(name = ["einvoice.checkout-drafts.enabled"], havingValue = "true", matchIfMissing = true)
class CheckoutDraftScheduler(
    private val drafts: ProcessCheckoutDraftsUseCase,
    private val reservationDrafts: ProcessReservationCheckoutDraftsUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(scheduler = "einvoiceRuntimeScheduler", fixedDelayString = "\${einvoice.checkout-drafts.delay-ms:30000}")
    fun run() {
        try {
            drafts.execute()
            reservationDrafts.execute()
        } catch (failure: Exception) {
            logger.error("Checkout draft queue failed ({})", failure.javaClass.name)
        }
    }
}
