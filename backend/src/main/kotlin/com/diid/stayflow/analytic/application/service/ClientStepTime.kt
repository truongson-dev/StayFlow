package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.domain.model.ProcessEvent
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * When a screen's report happened: the moment the server received it, or, for a report that waited in the screen's queue,
 * [clientElapsedMs] after the case opened by the screen's clock. Never before the case's last event nor after [now].
 */
internal fun clientStepTime(
    history: List<ProcessEvent>,
    clientElapsedMs: Long?,
    now: Instant,
): Instant {
    val received = now.truncatedTo(ChronoUnit.MICROS)
    if (clientElapsedMs == null) return received
    val opened = history.first().occurredAt
    val claimed = if (clientElapsedMs >= Duration.between(opened, received).toMillis()) received else opened.plusMillis(clientElapsedMs)
    return minOf(maxOf(claimed, history.maxOf { it.occurredAt }), received)
}
