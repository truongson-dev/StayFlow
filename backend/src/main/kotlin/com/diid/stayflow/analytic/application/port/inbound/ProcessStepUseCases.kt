package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.command.AbandonGuestCheckoutAttemptCommand
import com.diid.stayflow.analytic.application.command.ApplyProcessStepsCommand
import com.diid.stayflow.analytic.application.command.OpenProcessCaseCommand
import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.result.AbandonedGuestCheckoutAttemptResult
import com.diid.stayflow.analytic.application.result.OpenedProcessCaseResult
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.analytic.application.result.RecordedProcessStepResult

/** The current actor opens a case of the active version of a process, which fixes the case's start. */
fun interface OpenProcessCaseUseCase {
    fun execute(command: OpenProcessCaseCommand): OpenedProcessCaseResult
}

/** The current actor's screen reports one step of a case it can act in; the same step sent again records nothing. */
fun interface RecordProcessStepUseCase {
    fun execute(command: RecordProcessStepCommand): RecordedProcessStepResult
}

/**
 * The guest's screen drops a checkout request it began and never confirmed: the attempt ends there, abandoned. A case in
 * any other state (confirmed, taken up by the desk, already ended) is left as it is and the answer says so.
 */
fun interface AbandonGuestCheckoutAttemptUseCase {
    fun execute(command: AbandonGuestCheckoutAttemptCommand): AbandonedGuestCheckoutAttemptResult
}

/**
 * Server facts of other contexts move a case's token through the same walker as a screen's steps. Joins the caller's
 * business transaction, so the steps and the fact commit or roll back together, but a case that cannot take them is
 * [ProcessFactOutcome.Refused], never an exception: an exception through the caller's transaction would roll the fact
 * back, and the process log only observes it. Only a failing infrastructure throws.
 */
fun interface ApplyProcessStepsUseCase {
    fun execute(command: ApplyProcessStepsCommand): ProcessFactOutcome
}
