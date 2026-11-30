package com.diid.stayflow.guest.adapter.inbound.scheduling

import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** Q12 retention: a failed run is an ERROR with the backlog size, never with any personal data. */
@Component
@ConditionalOnProperty(name = ["guest.purge.enabled"], havingValue = "true", matchIfMissing = true)
class GuestIdentityPurgeScheduler(
    private val purge: PurgeGuestIdentitiesUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelayString = "\${guest.purge.delay-ms:300000}")
    fun run() {
        try {
            purge.execute()
        } catch (failure: Exception) {
            val overdue = runCatching { purge.overdue().toString() }.getOrDefault("unknown")
            logger.error("Guest identity purge failed ({}); overdue unpurged identities: {}", failure.javaClass.name, overdue)
        }
    }
}
