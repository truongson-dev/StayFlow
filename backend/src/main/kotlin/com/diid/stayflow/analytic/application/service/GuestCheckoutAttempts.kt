package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.domain.model.CheckoutDesk
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import java.time.Instant

/**
 * Ends the checkout attempt a guest began on the PWA and never confirmed (Q295 = A): the case aborts where the guest's step
 * waits (`PI_ABORT`, status ABORTED, with the `reason`) and its subject may open a new one. The guest's cancel and the desk
 * opening the same room's checkout both end it, so the desk starts a case of its own at its own time instead of taking up
 * one that began earlier. A case in any other state is left as it is: a request the guest confirmed, a case the desk
 * already works, one that ended, or a version 1 case.
 */
class GuestCheckoutAttempts(
    private val recorder: ProcessEventRecorder,
    private val subjects: ProcessCaseSubjectRepository,
) {
    /** Whether the case of [caseId] was such an attempt, now ended at [at] (never before its last event). */
    fun abandon(
        accommodationId: String,
        processVersion: Int,
        caseId: String,
        reason: String,
        actorId: String?,
        at: Instant,
    ): Boolean {
        if (processVersion < CheckoutProcess.STEP_TIMES_VERSION) return false
        var ended: Instant? = null
        recorder.tryRecord(accommodationId, CheckoutProcess.ID, processVersion, caseId, at) { history ->
            if (history.isEmpty() || history.first().accommodationId != accommodationId) return@tryRecord emptyList()
            val moment = at.coerceAtLeast(history.maxOf { it.occurredAt })
            CheckoutDesk(history).abandonGuestAttempt(reason, actorId, moment).also { if (it.isNotEmpty()) ended = moment }
        }
        ended?.let { subjects.close(CheckoutProcess.ID, caseId, it) }
        return ended != null
    }
}
