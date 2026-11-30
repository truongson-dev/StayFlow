package com.diid.stayflow.analytic.domain.model

import java.time.Instant

/**
 * A fact a process case appends; event ID, sequence and delivery state are assigned when it is recorded. [occurredAt]
 * back-dates the fact to when it happened, a server time the case read from StayFlow's own records and never a client
 * clock; null takes the time the whole call records at.
 */
data class ProcessEventDraft(
    val elementId: String,
    val elementInstanceId: String,
    val lifecycle: ProcessLifecycle,
    val incomingFlowIds: List<String>,
    val actorId: String?,
    val attributes: Map<String, Any?> = emptyMap(),
    val occurredAt: Instant? = null,
)
