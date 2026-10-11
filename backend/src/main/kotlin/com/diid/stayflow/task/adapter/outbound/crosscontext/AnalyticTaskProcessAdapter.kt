package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.command.RecordCheckoutInspectionProgressCommand
import com.diid.stayflow.analytic.application.command.RecordGuestServiceRequestProgressCommand
import com.diid.stayflow.analytic.application.command.RecordStaffTaskProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutInspectionProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordGuestServiceRequestProgressUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordStaffTaskProgressUseCase
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.model.TaskProcessLink
import java.time.Instant

/** Routes each server-owned task case to its analytic use case. */
class AnalyticTaskProcessAdapter(
    private val progress: RecordGuestServiceRequestProgressUseCase,
    private val inspections: RecordCheckoutInspectionProgressUseCase,
    private val staffTasks: RecordStaffTaskProgressUseCase,
) : TaskProcessCapture {
    override fun record(
        task: Task,
        link: TaskProcessLink,
        step: TaskProcessStep,
        actorId: String?,
        staffId: String?,
        previousStaffId: String?,
        at: Instant,
    ) = analyticCall {
        // The saved task owns assignment truth; the event actor may be reception or a scheduler.
        val assignedStaffId = staffId ?: task.ownerStaffId
        // These tasks enter the assignable pool when created. DND/adjusted clocks are not timestamps of READY.
        val readyAt =
            task.createdAt.takeIf {
                (task.guestCreated || task.origin == "checkout_inspection") &&
                    task.deferral == null && task.waitingPauseMillis == 0L
            }
        when (link.kind) {
            TaskCaseKind.OWN_WORK -> {
                staffTasks.execute(
                    RecordStaffTaskProgressCommand(
                        task.accommodationId,
                        link.caseId,
                        step.name.lowercase(),
                        task.id,
                        actorId,
                        at,
                        assignedStaffId,
                        previousStaffId,
                        task.origin,
                    ),
                )
            }

            TaskCaseKind.CHECKOUT -> {
                inspections.execute(
                    RecordCheckoutInspectionProgressCommand(
                        task.accommodationId,
                        link.caseId,
                        step.name.lowercase(),
                        task.id,
                        actorId,
                        at,
                        assignedStaffId,
                        previousStaffId,
                        taskReadyAt = readyAt,
                    ),
                )
            }

            TaskCaseKind.GUEST_REQUEST -> {
                progress.execute(
                    RecordGuestServiceRequestProgressCommand(
                        task.accommodationId,
                        link.caseId,
                        step.name.lowercase(),
                        task.id,
                        actorId,
                        at,
                        assignedStaffId,
                        task.category.code,
                        previousStaffId,
                        taskReadyAt = readyAt,
                    ),
                )
            }
        }
    }
}

/** A rejected case surfaces as TASK_PROCESS_INVALID_INPUT/CONFLICT/FORBIDDEN so clients can start a new case. */
internal fun <T> analyticCall(block: () -> T): T =
    taskContext {
        try {
            block()
        } catch (failure: AnalyticOperationException) {
            val kind =
                when (failure.kind) {
                    AnalyticOperationFailureKind.INVALID_INPUT -> TaskOperationFailureKind.INVALID_INPUT
                    AnalyticOperationFailureKind.UNAUTHENTICATED -> TaskOperationFailureKind.UNAUTHENTICATED
                    AnalyticOperationFailureKind.FORBIDDEN -> TaskOperationFailureKind.FORBIDDEN
                    AnalyticOperationFailureKind.NOT_FOUND -> TaskOperationFailureKind.NOT_FOUND
                    AnalyticOperationFailureKind.CONFLICT -> TaskOperationFailureKind.CONFLICT
                    AnalyticOperationFailureKind.UNAVAILABLE -> TaskOperationFailureKind.UNAVAILABLE
                }
            throw TaskOperationException("TASK_PROCESS_${kind.name}", kind, "Process case rejected the task transition")
        }
    }
