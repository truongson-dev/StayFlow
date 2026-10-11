package com.diid.stayflow.booking.adapter.inbound.scheduling

import com.diid.stayflow.booking.application.port.inbound.ActivateDueReservationsUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@ConditionalOnProperty(name = ["reservation.activation.enabled"], havingValue = "true", matchIfMissing = true)
class ReservationActivationScheduler(
    private val activate: ActivateDueReservationsUseCase,
) {
    @Scheduled(fixedDelayString = "\${reservation.activation.delay-ms:30000}")
    fun run() {
        activate.execute()
    }
}
