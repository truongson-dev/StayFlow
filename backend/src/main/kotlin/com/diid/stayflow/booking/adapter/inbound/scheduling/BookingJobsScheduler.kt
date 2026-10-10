package com.diid.stayflow.booking.adapter.inbound.scheduling

import com.diid.stayflow.booking.application.port.inbound.ExpireHoldBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.ScheduleStayoverHousekeepingUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** Contract 03 §3 jobs, every minute by default; per-booking failures are logged by the jobs themselves. */
@Component
@ConditionalOnProperty(name = ["booking.jobs.enabled"], havingValue = "true", matchIfMissing = true)
class BookingJobsScheduler(
    private val expireHolds: ExpireHoldBookingsUseCase,
    private val markNoShows: MarkNoShowBookingsUseCase,
    private val housekeeping: ScheduleStayoverHousekeepingUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelayString = "\${booking.jobs.delay-ms:60000}")
    fun run() {
        runCatching { expireHolds.execute() }.onFailure { logger.error("Booking hold expiry failed ({})", it.javaClass.name) }
        runCatching { markNoShows.execute() }.onFailure { logger.error("Booking no-show scan failed ({})", it.javaClass.name) }
        runCatching { housekeeping.execute() }.onFailure { logger.error("Stayover housekeeping scan failed ({})", it.javaClass.name) }
    }
}
