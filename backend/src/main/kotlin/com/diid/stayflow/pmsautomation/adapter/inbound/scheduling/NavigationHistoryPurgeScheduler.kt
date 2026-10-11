package com.diid.stayflow.pmsautomation.adapter.inbound.scheduling

import com.diid.stayflow.pmsautomation.application.port.inbound.PurgeNavigationHistoryUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** PMS navigation retention; a failed run is logged by error type only, never with page data. */
@Component
@ConditionalOnProperty(name = ["stayflow.pmsautomation.enabled"], havingValue = "true")
class NavigationHistoryPurgeScheduler(
    private val purge: PurgeNavigationHistoryUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelayString = "\${stayflow.pmsautomation.purge-delay-ms:3600000}")
    fun run() {
        try {
            purge.execute()
        } catch (failure: Exception) {
            logger.error("PMS navigation history purge failed ({})", failure.javaClass.name)
        }
    }
}
