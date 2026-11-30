package com.diid.stayflow.analytic.application.command

import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import java.time.Instant

/** A screen opens a case of [processId] for [subjectType] ([ProcessCaseReferenceType] name) [subjectId]. */
data class OpenProcessCaseCommand(
    val accommodationId: String,
    val processId: String,
    val subjectType: String,
    val subjectId: String,
)

/**
 * The current actor's screen reports one transition of a token ([lifecycle] is a ProcessLifecycle name). [clientSeq]
 * numbers the case's steps for the screen and makes a resend harmless; [clientElapsedMs] is how long after the case
 * opened the screen's own clock says the step happened, sent only when the step could not be sent at once.
 */
data class RecordProcessStepCommand(
    val accommodationId: String,
    val processId: String,
    val caseId: String,
    val elementId: String,
    val lifecycle: String,
    val next: String?,
    val clientSeq: Long?,
    val clientElapsedMs: Long?,
)

/**
 * The guest's screen drops an attempt it began on the checkout confirmation ([reason] is one of the screen's reasons,
 * `guest_cancelled`). [clientElapsedMs] is how long after the case opened the screen's clock says the guest dropped it,
 * sent only when the report could not go out at once.
 */
data class AbandonGuestCheckoutAttemptCommand(
    val accommodationId: String,
    val processId: String,
    val caseId: String,
    val reason: String,
    val clientElapsedMs: Long?,
)

/**
 * One step of a server fact; [next] names where the token goes on when the process leaves a choice, [via] the activity
 * the token went through to reach this one when the process leaves a choice on the way.
 */
data class ProcessStepInput(
    val elementId: String,
    val lifecycle: String,
    val next: String? = null,
    val attributes: Map<String, Any?> = emptyMap(),
    val via: String? = null,
)

/**
 * A server fact moves the token of an existing case of [accommodationId]: [steps] apply in order at [occurredAt], in one
 * case lock. Unlike a screen, it may also touch machine activities. A step of a person's activity is by [actorId]; a
 * machine's has no actor. [subjects] are what the fact is about: the case must follow them and nothing else, or the
 * fact is not about this case.
 */
data class ApplyProcessStepsCommand(
    val accommodationId: String,
    val processId: String,
    val caseId: String,
    val subjects: List<ProcessCaseReference>,
    val actorId: String?,
    val occurredAt: Instant,
    val steps: List<ProcessStepInput>,
)
