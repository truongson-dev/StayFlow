package com.diid.stayflow.analytic.adapter.inbound.scheduling

import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestServiceRequestsUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** BPMN-02: sweeps the guest request cases left at entry once a minute; a failed case is retried by the next sweep. */
@Component
@ConditionalOnProperty(name = ["analytic.abandoned-requests.enabled"], havingValue = "true", matchIfMissing = true)
class AbandonedGuestServiceRequestScheduler(
    private val abandon: AbandonGuestServiceRequestsUseCase,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        initialDelayString = "\${analytic.abandoned-requests.delay-ms:60000}",
        fixedDelayString = "\${analytic.abandoned-requests.delay-ms:60000}",
    )
    fun run() {
        val result = abandon.execute()
        if (result.failedCaseIds.isNotEmpty()) {
            log.warn("Abandoned guest request cases will be retried: {}", result.failedCaseIds.size)
        }
    }
}
