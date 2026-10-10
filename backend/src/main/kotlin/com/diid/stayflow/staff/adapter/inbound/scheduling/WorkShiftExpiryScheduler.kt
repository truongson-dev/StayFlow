package com.diid.stayflow.staff.adapter.inbound.scheduling

import com.diid.stayflow.staff.application.port.inbound.ExpireDueWorkShiftsUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@ConditionalOnProperty(name = ["staff.work-shift.expiry-enabled"], havingValue = "true", matchIfMissing = true)
class WorkShiftExpiryScheduler(
    private val expire: ExpireDueWorkShiftsUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(
        fixedDelayString = "\${staff.work-shift.expiry-delay-ms:10000}",
        initialDelayString = "\${staff.work-shift.expiry-delay-ms:10000}",
    )
    fun expire() {
        try {
            expire.execute()
        } catch (failure: RuntimeException) {
            logger.warn("Work shift expiry batch failed; retrying at the next tick", failure)
        }
    }
}
