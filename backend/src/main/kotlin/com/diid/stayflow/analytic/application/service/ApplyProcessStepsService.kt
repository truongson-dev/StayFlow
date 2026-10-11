package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.ApplyProcessStepsCommand
import com.diid.stayflow.analytic.application.port.inbound.ApplyProcessStepsUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import java.time.temporal.ChronoUnit

/**
 * The steps of a server fact happen at the time the fact gives, which the recorder holds to the case's order: never in
 * the future, never before an event already recorded. They apply one after the other, each seeing the events of the
 * ones before it, so one fact can carry a token across several activities. The case is the one of the version it was
 * opened with, in the accommodation the fact is about and about the subjects the fact names; otherwise nothing records.
 * A case opened for an arrival no fact has bound yet is bound by the first fact, through the groups and bookings its steps
 * carry; the facts after it must share one of them.
 *
 * The fact has happened already and the process log only observes it, so a case that cannot take the steps is
 * [ProcessFactOutcome.Refused] and nothing of them is written: the walker plans every step before the recorder writes
 * the first, and no refusal travels as an exception through the transaction of the fact.
 */
class ApplyProcessStepsService(
    private val work: AnalyticUnitOfWork,
    private val events: ProcessEventRepository,
    private val graphs: ProcessGraphs,
    private val recorder: ProcessEventRecorder,
) : ApplyProcessStepsUseCase {
    override fun execute(command: ApplyProcessStepsCommand): ProcessFactOutcome =
        try {
            apply(command)
        } catch (refusal: AnalyticFailure) {
            refused(command, refusal)
        }

    private fun apply(command: ApplyProcessStepsCommand): ProcessFactOutcome {
        analyticRequire(command.steps.isNotEmpty(), AnalyticFailureKind.INVALID_INPUT, "At least one process step is required")
        analyticRequire(
            command.subjects.isNotEmpty(),
            AnalyticFailureKind.INVALID_INPUT,
            "The subjects of the process steps are required",
        )
        val steps = command.steps.map { ProcessStep(it.elementId, ProcessLifecycle.parse(it.lifecycle), it.next, it.attributes, it.via) }
        val opening = events.caseEvents(command.processId, command.caseId).firstOrNull()
        analyticRequire(
            opening != null && opening.accommodationId == command.accommodationId,
            AnalyticFailureKind.NOT_FOUND,
            "Process case not found",
            "ANALYTIC_PROCESS_CASE_NOT_FOUND",
        )
        val graph = graphs.of(command.processId, opening!!.processVersion)
        val at = command.occurredAt.truncatedTo(ChronoUnit.MICROS)
        val refusal =
            work.execute {
                recorder.tryRecord(command.accommodationId, command.processId, opening.processVersion, command.caseId, at) { history ->
                    requireSubject(command, history)
                    val walker = ProcessTokenWalker(graph, history, recorder::newId)
                    steps.flatMap { step ->
                        val person = graph.node(step.elementId)?.kind?.human == true
                        walker.apply(step, ProcessStepOrigin.SERVER, if (person) command.actorId else null, at)
                    }
                }
            }
        return refusal?.let { refused(command, it) } ?: ProcessFactOutcome.Accepted
    }

    private fun refused(
        command: ApplyProcessStepsCommand,
        refusal: AnalyticFailure,
    ) = ProcessFactOutcome.Refused(command.caseId, refusal.code, refusal.message ?: refusal.code)

    /**
     * Read under the case lock, because an arrival is bound by the first commit that records steps: the commit after it
     * must share a group or a booking with what that one was about.
     */
    private fun requireSubject(
        command: ApplyProcessStepsCommand,
        history: List<ProcessEvent>,
    ) {
        val followed = ProcessCaseReference.followed(history.map { it.attributes }) ?: return
        analyticRequire(
            command.subjects.any { it in followed },
            AnalyticFailureKind.CONFLICT,
            "Process case follows another subject",
            "ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH",
        )
    }
}
