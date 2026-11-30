package com.diid.stayflow.shared.bootstrap.config

import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.time.format.DateTimeParseException

/**
 * Decides, once at startup, whether the application clock runs behind wall time.
 *
 * Only the OS environment can enable the offset: system properties, `JAVA_TOOL_OPTIONS` and property files cannot.
 * With [OFFSET] unset or blank the clock is the system UTC clock. With it set, startup fails unless the process is
 * marked a development or staging deployment, the offset is a negative ISO-8601 duration no longer than [LIMIT], and push
 * delivery and DiFlow are off, since both would carry application-time instants to systems that run on wall time.
 * The offset is fixed for the life of the process; there is no runtime control.
 */
object DevelopmentClockGuard {
    const val OFFSET = "STAYFLOW_DEV_CLOCK_OFFSET"
    const val DEPLOYMENT = "STAYFLOW_DEPLOYMENT_ENVIRONMENT"
    val LIMIT: Duration = Duration.ofDays(31)
    private val logger = LoggerFactory.getLogger(DevelopmentClockGuard::class.java)

    fun clock(
        environment: Map<String, String>,
        pushEnabled: Boolean,
        diflowEnabled: Boolean,
        guestWebPushEnabled: Boolean = false,
    ): Clock {
        val raw = environment[OFFSET]?.trim().orEmpty()
        if (raw.isEmpty()) return Clock.systemUTC()
        check(environment[DEPLOYMENT] in setOf("development", "staging")) {
            "$OFFSET requires $DEPLOYMENT=development or staging"
        }
        val offset =
            try {
                Duration.parse(raw)
            } catch (_: DateTimeParseException) {
                error("$OFFSET must be an ISO-8601 duration such as -P3DT2H")
            }
        check(offset.isNegative && offset >= LIMIT.negated()) { "$OFFSET must be negative and no longer than $LIMIT" }
        check(!pushEnabled) { "$OFFSET cannot run with push delivery enabled" }
        check(!guestWebPushEnabled) { "$OFFSET cannot run with guest web push delivery enabled" }
        check(!diflowEnabled) { "$OFFSET cannot run with DiFlow delivery enabled" }
        logger.warn("DEVELOPMENT CLOCK OFFSET ACTIVE: application time runs {} behind wall time.", offset.negated())
        return Clock.offset(Clock.systemUTC(), offset)
    }
}
