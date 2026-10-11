package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.TaskChannelContext
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.task.application.port.inbound.ReadTaskCommunicationContextUseCase
import com.diid.stayflow.task.application.query.ReadTaskCommunicationContextQuery
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind

class TaskCommunicationContextAdapter(
    private val tasks: ReadTaskCommunicationContextUseCase,
) : CommunicationTaskContext {
    override fun read(
        taskId: String,
        accommodationId: String,
    ) = try {
        tasks.execute(ReadTaskCommunicationContextQuery(accommodationId, taskId))?.let {
            TaskChannelContext(it.id, it.accommodationId, it.reservationId, it.ownerStaffId, it.readOnly)
        }
    } catch (failure: TaskOperationException) {
        throw failure.toCommunicationFailure("Task context is unavailable")
    }
}

/** A Task failure as Communication reports it, kind for kind. */
internal fun TaskOperationException.toCommunicationFailure(message: String): CommunicationFailure {
    val kind =
        when (kind) {
            TaskOperationFailureKind.INVALID_INPUT,
            TaskOperationFailureKind.PAYLOAD_TOO_LARGE,
            -> CommunicationFailureKind.INVALID_INPUT

            TaskOperationFailureKind.UNAUTHENTICATED -> CommunicationFailureKind.UNAUTHENTICATED

            TaskOperationFailureKind.FORBIDDEN -> CommunicationFailureKind.FORBIDDEN

            TaskOperationFailureKind.NOT_FOUND -> CommunicationFailureKind.NOT_FOUND

            TaskOperationFailureKind.CONFLICT -> CommunicationFailureKind.CONFLICT

            TaskOperationFailureKind.UNAVAILABLE -> CommunicationFailureKind.UNAVAILABLE
        }
    return CommunicationFailure("COMMUNICATION_TASK_${kind.name}", kind, message)
}
