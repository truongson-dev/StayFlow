package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.RecordGuestServiceRequestProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordGuestServiceRequestProgressUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProgress
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.WalkedGuestServiceRequestCase

/**
 * The calling context has already authorized the business transition; this only records its BPMN path.
 *
 * A case of version 1 is drawn whole and any step it cannot take fails the transition, as it always did. A case whose
 * steps are walked ([GuestServiceRequestProcess.WALKED_FROM_VERSION]) is only observed: the one fact the task
 * depends on is the request being sent, which the case takes once and from its guest (a case already used or another
 * guest's refuses the task, so the screen opens a new case); every later fact the case cannot take records nothing and
 * never fails the transition of the task.
 */
class RecordGuestServiceRequestProgressService(
    private val work: AnalyticUnitOfWork,
    private val graphs: ProcessGraphs,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
) : RecordGuestServiceRequestProgressUseCase {
    override fun execute(command: RecordGuestServiceRequestProgressCommand) =
        boundary.execute {
            val step = GuestServiceRequestStep.parse(command.step)
            work.execute {
                val version = recorder.versionOf(GuestServiceRequestProcess.ID, command.caseId)
                analyticRequire(version != null, AnalyticFailureKind.INVALID_INPUT, "Process case does not exist")
                if (version!! >= GuestServiceRequestProcess.WALKED_FROM_VERSION) {
                    walked(command, version, step)
                } else {
                    whole(command, version, step)
                }
            }
        }

    private fun whole(
        command: RecordGuestServiceRequestProgressCommand,
        version: Int,
        step: GuestServiceRequestStep,
    ) = recorder.record(command.accommodationId, GuestServiceRequestProcess.ID, version, command.caseId, command.occurredAt) { history ->
        val case = GuestServiceRequestCase.rehydrate(history)
        analyticRequire(case != null, AnalyticFailureKind.INVALID_INPUT, "Process case does not exist")
        case!!.requireLink(command.accommodationId, version)
        withReadiness(command, case.advance(step, progress(command), recorder::newId))
    }

    private fun walked(
        command: RecordGuestServiceRequestProgressCommand,
        version: Int,
        step: GuestServiceRequestStep,
    ) {
        val drafts = { history: List<ProcessEvent> ->
            val case = WalkedGuestServiceRequestCase.rehydrate(graphs.of(GuestServiceRequestProcess.ID, version), history)
            analyticRequire(case != null, AnalyticFailureKind.INVALID_INPUT, "Process case does not exist")
            case!!.requireLink(command.accommodationId, version)
            withReadiness(command, case.advance(step, progress(command), command.occurredAt, recorder::newId))
        }
        if (step == GuestServiceRequestStep.SUBMITTED) {
            recorder.record(command.accommodationId, GuestServiceRequestProcess.ID, version, command.caseId, command.occurredAt, drafts)
        } else {
            recorder.tryRecord(
                command.accommodationId,
                GuestServiceRequestProcess.ID,
                version,
                command.caseId,
                command.occurredAt,
                drafts,
            )
        }
    }

    private fun progress(command: RecordGuestServiceRequestProgressCommand) =
        GuestServiceRequestProgress(command.taskId, command.actorId, command.staffId, command.category, command.previousStaffId)

    /** The moment the task entered the pool its staff claim from, on the start of the service. */
    private fun withReadiness(
        command: RecordGuestServiceRequestProgressCommand,
        drafts: List<ProcessEventDraft>,
    ) = drafts.map { draft ->
        val readyAt = command.taskReadyAt
        if (draft.elementId == GuestServiceRequestProcess.PERFORM_SERVICE &&
            draft.lifecycle == ProcessLifecycle.START &&
            readyAt != null &&
            !readyAt.isAfter(command.occurredAt)
        ) {
            draft.copy(attributes = draft.attributes + ("ready_at" to readyAt.toString()))
        } else {
            draft
        }
    }
}
