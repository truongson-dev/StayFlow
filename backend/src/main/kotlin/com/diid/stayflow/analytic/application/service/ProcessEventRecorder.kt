package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticProcessThresholds
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Appends one case's facts inside the current transaction. The case lock serializes readers of the case history,
 * so sequences stay gap free; event IDs are allocated here and never supplied by callers.
 *
 * A draft without its own time occurs at [record]'s `occurredAt`. A back-dated draft ([ProcessEventDraft.occurredAt])
 * must not lie in the future nor before any event recorded ahead of it, in the case history or earlier in the same
 * call, so DiFlow replays the case in sequence order; otherwise nothing of the call is recorded.
 */
class ProcessEventRecorder(
    private val repository: ProcessEventRepository,
    private val wakeup: ProcessEventWakeup,
    private val clock: Clock,
    private val clientSource: String,
    private val schemaVersion: String,
    private val timeZones: AnalyticAccommodationTimeZone? = null,
    private val thresholds: AnalyticProcessThresholds? = null,
) {
    fun record(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        caseId: String,
        occurredAt: Instant,
        drafts: (history: List<ProcessEvent>) -> List<ProcessEventDraft>,
    ) = insert(plan(accommodationId, processId, processVersion, caseId, occurredAt, drafts))

    /**
     * [record] for a fact whose process log must never fail the business that caused it: a case that cannot take the
     * drafts is a [AnalyticFailure] handed back, not thrown. Nothing is written then, and no exception passes through
     * the caller's transaction, which an exception would doom to roll back.
     */
    fun tryRecord(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        caseId: String,
        occurredAt: Instant,
        drafts: (history: List<ProcessEvent>) -> List<ProcessEventDraft>,
    ): AnalyticFailure? {
        val events =
            try {
                plan(accommodationId, processId, processVersion, caseId, occurredAt, drafts)
            } catch (refusal: AnalyticFailure) {
                return refusal
            }
        insert(events)
        return null
    }

    /** Everything that can refuse, before the first row is written. */
    private fun plan(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        caseId: String,
        occurredAt: Instant,
        drafts: (history: List<ProcessEvent>) -> List<ProcessEventDraft>,
    ): List<ProcessEvent> {
        analyticRequire(
            clientSource.isNotBlank() && schemaVersion.isNotBlank(),
            AnalyticFailureKind.UNAVAILABLE,
            "Analytic event source is not configured",
        )
        repository.lockCase(processId, caseId)
        val history = repository.caseEvents(processId, caseId)
        val appended = drafts(history)
        if (appended.isEmpty()) return emptyList()
        // Freeze the case calendar; an accommodation changing zone must not move earlier facts between days.
        val timeZone =
            history.firstNotNullOfOrNull { it.attributes["timezone"] as? String }
                ?: timeZones?.timeZone(accommodationId)
        val appliedThresholds =
            if (appended.any { it.lifecycle == ProcessLifecycle.START }) {
                thresholds?.read(accommodationId, processId, processVersion).orEmpty()
            } else {
                emptyMap()
            }
        val taskDefault =
            if (appended.any {
                    it.lifecycle == ProcessLifecycle.START && it.attributes["task_id"] is String && it.elementId !in appliedThresholds
                }
            ) {
                thresholds?.taskProcessingDefault(accommodationId)
            } else {
                null
            }
        val now = clock.instant()
        var latest = history.maxOfOrNull { it.occurredAt }
        val events =
            appended.mapIndexed { index, draft ->
                val at = (draft.occurredAt ?: occurredAt).truncatedTo(ChronoUnit.MICROS)
                if (draft.occurredAt != null) {
                    analyticRequire(
                        !at.isAfter(now),
                        AnalyticFailureKind.INVALID_INPUT,
                        "Process event cannot occur in the future",
                        "ANALYTIC_EVENT_IN_FUTURE",
                    )
                    analyticRequire(
                        latest == null || !at.isBefore(latest),
                        AnalyticFailureKind.INVALID_INPUT,
                        "Process event cannot occur before an event recorded ahead of it",
                        "ANALYTIC_EVENT_OUT_OF_ORDER",
                    )
                }
                latest = if (latest == null || at.isAfter(latest)) at else latest
                ProcessEvent.record(
                    newId(),
                    clientSource,
                    accommodationId,
                    schemaVersion,
                    processId,
                    processVersion,
                    caseId,
                    (history.lastOrNull()?.sequence ?: 0) + index + 1,
                    draft.elementId,
                    draft.elementInstanceId,
                    draft.lifecycle,
                    draft.incomingFlowIds,
                    at,
                    draft.actorId,
                    draft.attributes +
                        buildMap {
                            if (timeZone != null) put("timezone", timeZone)
                            if (draft.lifecycle == ProcessLifecycle.START) {
                                (
                                    appliedThresholds[draft.elementId]
                                        ?: taskDefault?.takeIf { draft.attributes["task_id"] is String }
                                )?.let { put("processing_threshold_ms", it) }
                            }
                        },
                    now,
                )
            }
        return events
    }

    private fun insert(events: List<ProcessEvent>) {
        if (events.isEmpty()) return
        events.forEach(repository::insert)
        wakeup.recorded()
    }

    /** The version a case was recorded at: callers name a case, never the definition version it follows. */
    fun versionOf(
        processId: String,
        caseId: String,
    ): Int? = repository.caseVersion(processId, caseId)

    fun newId(): String = UUID.randomUUID().toString()
}
