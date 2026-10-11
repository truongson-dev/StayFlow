package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.RecordCheckoutInspectionProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutInspectionProgressUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle

/**
 * The task context has already authorized the inspection task's transition; this draws it on the room's checkout case.
 * A task step the process does not draw, or one the case no longer waits for, records nothing: the inspection may
 * outlive its case (cancelled checkout, desk confirmation).
 */
class RecordCheckoutInspectionProgressService(
    private val work: AnalyticUnitOfWork,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
) : RecordCheckoutInspectionProgressUseCase {
    override fun execute(command: RecordCheckoutInspectionProgressCommand) {
        boundary.execute {
            val step = CheckoutInspectionStep.parse(command.step) ?: return@execute
            work.execute {
                // A case that was never recorded has nothing to draw the inspection on.
                recorder.versionOf(CheckoutProcess.ID, command.caseId)?.let { version ->
                    draw(command, step, version)
                }
            }
        }
    }

    private fun draw(
        command: RecordCheckoutInspectionProgressCommand,
        step: CheckoutInspectionStep,
        version: Int,
    ) = recorder.record(
        command.accommodationId,
        CheckoutProcess.ID,
        version,
        command.caseId,
        command.occurredAt,
    ) { history ->
        val case = CheckoutCase.rehydrate(history) ?: return@record emptyList()
        case.requireAccommodation(command.accommodationId)
        case
            .inspection(
                step,
                command.taskId,
                command.actorId,
                command.staffId,
                command.previousStaffId,
                command.occurredAt,
                recorder::newId,
            ).map { draft ->
                val readyAt = command.taskReadyAt
                if (draft.elementId == CheckoutProcess.CHECK_ROOM && draft.lifecycle == ProcessLifecycle.START &&
                    readyAt != null && !readyAt.isAfter(command.occurredAt)
                ) {
                    draft.copy(attributes = draft.attributes + ("ready_at" to readyAt.toString()))
                } else {
                    draft
                }
            }
    }
}
