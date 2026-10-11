package com.diid.stayflow.booking.adapter.inbound.scheduling

import com.diid.stayflow.booking.application.port.inbound.FinalizeDueReservationsUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@ConditionalOnProperty(name = ["reservation.checkout.enabled"], havingValue = "true", matchIfMissing = true)
class ReservationCheckoutScheduler(
    private val finalize: FinalizeDueReservationsUseCase,
) {
    @Scheduled(fixedDelayString = "\${reservation.checkout.delay-ms:10000}")
    fun run() {
        finalize.execute()
    }
}
