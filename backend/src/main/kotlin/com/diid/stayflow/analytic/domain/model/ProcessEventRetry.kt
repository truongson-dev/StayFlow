package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import java.time.Instant

/** One operator-authorized retry for one rejection, without changing the execution fact or its identity. */
data class ProcessEventRetry(
    val eventId: String,
    val accommodationId: String,
    val failedAt: Instant,
    val failureReason: String?,
    val actorType: String,
    val actorId: String,
    val reason: String,
    val retriedAt: Instant,
) {
    init {
        analyticRequire(
            reason == reason.trim() && reason.length in 1..500 && reason.none(Char::isISOControl),
            AnalyticFailureKind.INVALID_INPUT,
            "Retry reason must be trimmed text of 1 to 500 characters",
        )
    }
}
