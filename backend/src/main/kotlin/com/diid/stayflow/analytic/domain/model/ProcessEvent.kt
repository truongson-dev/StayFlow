package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.service.ProcessEventBackoff
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * One immutable BPMN execution fact. Only the delivery state (attempts, next attempt, sent/failed and the failure
 * reason) changes after recording; the row is never purged.
 */
class ProcessEvent private constructor(
    val eventId: String,
    val clientSource: String,
    val accommodationId: String,
    val schemaVersion: String,
    val processId: String,
    val processVersion: Int,
    val caseId: String,
    val sequence: Int,
    val elementId: String,
    val elementInstanceId: String,
    val lifecycle: ProcessLifecycle,
    val incomingFlowIds: List<String>,
    val occurredAt: Instant,
    val actorId: String?,
    val attributes: Map<String, Any?>,
    val attemptCount: Int,
    val nextAttemptAt: Instant,
    val sentAt: Instant?,
    val failedAt: Instant?,
    /** Why DiFlow rejected the event; null while undelivered or sent, and for rows rejected before it was recorded. */
    val failureReason: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        listOf(eventId, clientSource, accommodationId, schemaVersion, processId, caseId, elementId, elementInstanceId)
            .forEach { analyticRequire(it.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Process event identifiers are required") }
        analyticRequire(actorId == null || actorId.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Actor ID cannot be blank")
        if (lifecycle == ProcessLifecycle.OBSERVE) {
            val name = attributes["observation_name"] as? String
            analyticRequire(
                name != null && name.isNotBlank() && name.length <= 120,
                AnalyticFailureKind.INVALID_INPUT,
                "Observation name is required and at most 120 characters",
            )
        }
        analyticRequire(processVersion > 0, AnalyticFailureKind.INVALID_INPUT, "Process version must be positive")
        analyticRequire(sequence > 0, AnalyticFailureKind.INVALID_INPUT, "Sequence must be positive")
        analyticRequire(incomingFlowIds.all { it.isNotBlank() }, AnalyticFailureKind.INVALID_INPUT, "Incoming flow IDs cannot be blank")
        analyticRequire(incomingFlowIds.size <= MAX_INCOMING_FLOWS, AnalyticFailureKind.INVALID_INPUT, "Too many incoming flows")
        analyticRequire(
            lifecycle.carriesIncomingFlows || incomingFlowIds.isEmpty(),
            AnalyticFailureKind.INVALID_INPUT,
            "Lifecycle ${lifecycle.name} cannot carry incoming flows",
        )
        analyticRequire(attemptCount >= 0, AnalyticFailureKind.INVALID_INPUT, "Attempt count cannot be negative")
        analyticRequire(sentAt == null || failedAt == null, AnalyticFailureKind.INVALID_INPUT, "Delivery cannot be both sent and failed")
        analyticRequire(
            failureReason == null || (failedAt != null && failureReason.length in 1..MAX_FAILURE_REASON),
            AnalyticFailureKind.INVALID_INPUT,
            "Failure reason belongs to a failed delivery and is at most $MAX_FAILURE_REASON characters",
        )
    }

    val pending: Boolean get() = sentAt == null && failedAt == null

    /** Claims a delivery attempt before calling DiFlow, so a crash or concurrent worker waits for the backoff. */
    fun attempt(
        now: Instant,
        backoff: ProcessEventBackoff,
    ): ProcessEvent {
        requirePending()
        val attempts = attemptCount + 1
        return delivery(attempts, now.plus(backoff.delayAfter(attempts)), null, null, null, now)
    }

    /** Gives back a claimed attempt that never reached DiFlow, so the event is due again without extra backoff. */
    fun releaseAttempt(now: Instant): ProcessEvent {
        requirePending()
        analyticRequire(attemptCount > 0, AnalyticFailureKind.CONFLICT, "Process event has no claimed attempt")
        return delivery(attemptCount - 1, now, null, null, null, now)
    }

    fun sent(now: Instant): ProcessEvent {
        requirePending()
        return delivery(attemptCount, nextAttemptAt, now, null, null, now)
    }

    /** DiFlow will never accept the event; [reason] is DiFlow's answer without personal data. */
    fun failed(
        now: Instant,
        reason: String?,
    ): ProcessEvent {
        requirePending()
        return delivery(attemptCount, nextAttemptAt, null, now, reason, now)
    }

    /** Retries the same immutable event after the operator fixes the receiver or its mapping. */
    fun retryRejected(
        expectedFailedAt: Instant,
        now: Instant,
    ): ProcessEvent {
        analyticRequire(
            failedAt != null && failedAt == expectedFailedAt && sentAt == null,
            AnalyticFailureKind.CONFLICT,
            "The rejected delivery changed; reload before retrying",
        )
        return delivery(attemptCount, now, null, null, null, now)
    }

    private fun requirePending() = analyticRequire(pending, AnalyticFailureKind.CONFLICT, "Process event delivery is already complete")

    private fun delivery(
        attempts: Int,
        next: Instant,
        sent: Instant?,
        failed: Instant?,
        reason: String?,
        now: Instant,
    ) = ProcessEvent(
        eventId,
        clientSource,
        accommodationId,
        schemaVersion,
        processId,
        processVersion,
        caseId,
        sequence,
        elementId,
        elementInstanceId,
        lifecycle,
        incomingFlowIds,
        occurredAt,
        actorId,
        attributes,
        attempts,
        next,
        sent,
        failed,
        reason,
        createdAt,
        now,
    )

    companion object {
        const val MAX_INCOMING_FLOWS = 64
        const val MAX_FAILURE_REASON = 500

        /** Times are kept at PostgreSQL microsecond precision so stored facts round trip unchanged. */
        fun record(
            eventId: String,
            clientSource: String,
            accommodationId: String,
            schemaVersion: String,
            processId: String,
            processVersion: Int,
            caseId: String,
            sequence: Int,
            elementId: String,
            elementInstanceId: String,
            lifecycle: ProcessLifecycle,
            incomingFlowIds: List<String>,
            occurredAt: Instant,
            actorId: String?,
            attributes: Map<String, Any?>,
            now: Instant,
        ): ProcessEvent =
            ProcessEvent(
                eventId,
                clientSource,
                accommodationId,
                schemaVersion,
                processId,
                processVersion,
                caseId,
                sequence,
                elementId,
                elementInstanceId,
                lifecycle,
                incomingFlowIds.toList(),
                occurredAt.truncatedTo(ChronoUnit.MICROS),
                actorId,
                attributes.toMap(),
                0,
                now,
                null,
                null,
                null,
                now,
                now,
            )

        internal fun rehydrate(
            eventId: String,
            clientSource: String,
            accommodationId: String,
            schemaVersion: String,
            processId: String,
            processVersion: Int,
            caseId: String,
            sequence: Int,
            elementId: String,
            elementInstanceId: String,
            lifecycle: ProcessLifecycle,
            incomingFlowIds: List<String>,
            occurredAt: Instant,
            actorId: String?,
            attributes: Map<String, Any?>,
            attemptCount: Int,
            nextAttemptAt: Instant,
            sentAt: Instant?,
            failedAt: Instant?,
            failureReason: String?,
            createdAt: Instant,
            updatedAt: Instant,
        ): ProcessEvent =
            ProcessEvent(
                eventId,
                clientSource,
                accommodationId,
                schemaVersion,
                processId,
                processVersion,
                caseId,
                sequence,
                elementId,
                elementInstanceId,
                lifecycle,
                incomingFlowIds,
                occurredAt,
                actorId,
                attributes,
                attemptCount,
                nextAttemptAt,
                sentAt,
                failedAt,
                failureReason,
                createdAt,
                updatedAt,
            )
    }
}
