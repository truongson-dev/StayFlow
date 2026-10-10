package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestServiceRequestsUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticReservationAccess
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.AbandonGuestServiceRequestsResult
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.WalkedGuestServiceRequestCase
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import java.time.Clock
import java.time.Duration

/**
 * BPMN-02: a case the PWA opened (the guest was shown the request form) but never submitted would wait at
 * `Task_BeginRequest`, or at `Task_TypeTextRequest` once the guest began typing, forever. Once its last step is older
 * than [GuestServiceRequestCase.ENTRY_WINDOW] (the PWA starts a new case before then), or as soon as the guest's stay is
 * no longer open, the system aborts it there (PI_ABORT, no actor, `reason` `idle_timeout` or `stay_ended`). Each case is
 * decided again under its case lock in its own transaction, so a submission that won the race keeps its case and one
 * failing case never holds back the others.
 */
class AbandonGuestServiceRequestsService(
    private val work: AnalyticUnitOfWork,
    private val events: ProcessEventRepository,
    private val reservations: AnalyticReservationAccess,
    private val graphs: ProcessGraphs,
    private val recorder: ProcessEventRecorder,
    private val clock: Clock,
) : AbandonGuestServiceRequestsUseCase {
    override fun execute(): AbandonGuestServiceRequestsResult {
        val now = clock.instant()
        val since = now.minus(LOOKBACK)
        // A case waits at entry after one of these last steps: version 1's started beginning of the request, and version
        // 2's beginning (scheduled again after "Quay lại", or started) and typing (scheduled by the first pick, or started).
        val entries =
            ENTRY_STEPS
                .flatMap { (elementId, lifecycle) ->
                    events.lastOfCases(GuestServiceRequestProcess.ID, elementId, lifecycle, since, BATCH)
                }.sortedWith(compareBy({ it.occurredAt }, { it.caseId }))
        var abandoned = 0
        val failed = mutableListOf<String>()
        for (entry in entries) {
            val reason =
                when {
                    !entry.occurredAt.plus(GuestServiceRequestCase.ENTRY_WINDOW).isAfter(now) -> {
                        GuestServiceRequestCase.REASON_IDLE_TIMEOUT
                    }

                    entry.actorId?.let(reservations::expiresAt)?.isAfter(now) != true -> {
                        GuestServiceRequestCase.REASON_STAY_ENDED
                    }

                    else -> {
                        continue
                    }
                }
            try {
                var recorded = false
                work.execute {
                    recorder.record(entry.accommodationId, entry.processId, entry.processVersion, entry.caseId, now) { history ->
                        abandon(history, reason).also { recorded = it.isNotEmpty() }
                    }
                }
                if (recorded) abandoned++
            } catch (failure: RuntimeException) {
                failed += entry.caseId
            }
        }
        return AbandonGuestServiceRequestsResult(abandoned, failed)
    }

    /** What aborts the case, none when its guest has gone on from the entry or the case is not at it. */
    private fun abandon(
        history: List<ProcessEvent>,
        reason: String,
    ): List<ProcessEventDraft> {
        val version = history.first().processVersion
        if (version < GuestServiceRequestProcess.WALKED_FROM_VERSION) {
            val case = GuestServiceRequestCase.rehydrate(history)
            return if (case?.position == GuestServiceRequestPosition.ENTERING) case.abandon(reason) else emptyList()
        }
        val case = WalkedGuestServiceRequestCase.rehydrate(graphs.of(GuestServiceRequestProcess.ID, version), history)
        return if (case?.position == GuestServiceRequestPosition.ENTERING) case.abandon(reason) else emptyList()
    }

    private companion object {
        /** A case left at entry longer ago was abandoned before this sweep existed; its history stays as it is. */
        val LOOKBACK: Duration = Duration.ofDays(7)
        const val BATCH = 200

        val ENTRY_STEPS =
            listOf(
                GuestServiceRequestProcess.BEGIN_REQUEST to ProcessLifecycle.START,
                GuestServiceRequestProcess.BEGIN_REQUEST to ProcessLifecycle.SCHEDULE,
                GuestServiceRequestProcess.TYPE_TEXT_REQUEST to ProcessLifecycle.SCHEDULE,
                GuestServiceRequestProcess.TYPE_TEXT_REQUEST to ProcessLifecycle.START,
            )
    }
}
