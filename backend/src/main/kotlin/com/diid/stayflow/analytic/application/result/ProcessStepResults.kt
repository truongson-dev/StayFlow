package com.diid.stayflow.analytic.application.result

import java.time.Instant

/** [created] is false when the subject already had an open case, which the screen then takes up instead of a second one. */
data class OpenedProcessCaseResult(
    val processId: String,
    val version: Int,
    val caseId: String,
    val openedAt: Instant,
    val created: Boolean = true,
)

/** [applied] is false when the same [clientSeq] was applied before: nothing was recorded this time. */
data class RecordedProcessStepResult(
    val processId: String,
    val caseId: String,
    val clientSeq: Long,
    val applied: Boolean,
)

/** [abandoned] is false when the case was not an unconfirmed guest attempt (any more): nothing was recorded. */
data class AbandonedGuestCheckoutAttemptResult(
    val processId: String,
    val caseId: String,
    val abandoned: Boolean,
)

/**
 * What the process log did with a fact the business already committed to. Process logging observes the business: a
 * [Refused] fact is not an error of the business, it only leaves no events in the case. Nothing is written then.
 */
sealed interface ProcessFactOutcome {
    /** The case took the fact, or there was no process to record it in. */
    data object Accepted : ProcessFactOutcome

    /** The case cannot take the fact as it stands: [caseId] stays as it was, [code] and [reason] say why. */
    data class Refused(
        val caseId: String,
        val code: String,
        val reason: String,
    ) : ProcessFactOutcome
}
