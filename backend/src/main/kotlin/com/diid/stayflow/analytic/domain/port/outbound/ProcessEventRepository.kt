package com.diid.stayflow.analytic.domain.port.outbound

import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import java.time.Instant

interface ProcessEventRepository {
    /** Scope-filtered row lock shared with dispatch settlement. */
    fun lockForRecovery(
        accommodationId: String,
        eventId: String,
    ): ProcessEvent?

    /** Stable id-ordered page of rejected events; never exposes another accommodation. */
    fun failedEvents(
        accommodationId: String,
        afterEventId: String?,
        limit: Int,
    ): List<ProcessEvent>

    /** Serializes sequence allocation for one process case until the current transaction ends. */
    fun lockCase(
        processId: String,
        caseId: String,
    )

    /** The definition version a case was recorded at, that of its first event; null while the case has no event. */
    fun caseVersion(
        processId: String,
        caseId: String,
    ): Int?

    /** Every recorded event of one case in sequence order. */
    fun caseEvents(
        processId: String,
        caseId: String,
    ): List<ProcessEvent>

    fun insert(event: ProcessEvent)

    /**
     * Up to [limit] events of [processId] at [elementId] in [lifecycle] that occurred since [since] and are still the
     * last event of their case, oldest first: the cases whose token still waits there.
     */
    fun lastOfCases(
        processId: String,
        elementId: String,
        lifecycle: ProcessLifecycle,
        since: Instant,
        limit: Int,
    ): List<ProcessEvent>

    /** Locks up to [limit] due events in delivery order, skipping rows another dispatcher holds. */
    fun lockDue(
        now: Instant,
        limit: Int,
    ): List<ProcessEvent>

    /** Locks the listed events that are still pending. */
    fun lockPending(eventIds: Collection<String>): List<ProcessEvent>

    /** Earliest next attempt among unsent events. */
    fun nextAttemptAt(): Instant?

    fun updateDeliveries(events: Collection<ProcessEvent>)

    /** Events DiFlow rejected that are still marked failed. */
    fun failedCount(): Long
}
