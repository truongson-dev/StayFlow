package com.diid.stayflow.staff.adapter.outbound.logging
import com.diid.stayflow.staff.application.port.outbound.StaffExpiryFailures
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component

@Component
class LoggingStaffExpiryFailures : StaffExpiryFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        shiftId: String,
        failure: RuntimeException,
    ) {
        logger.warn("Work shift {} could not expire; retrying on the next tick", shiftId, failure)
    }
}
