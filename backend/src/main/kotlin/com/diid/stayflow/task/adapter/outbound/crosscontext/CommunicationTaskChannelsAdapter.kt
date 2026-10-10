package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.command.ArchiveTaskChannelCommand
import com.diid.stayflow.communication.application.command.EnsureTaskChannelCommand
import com.diid.stayflow.communication.application.port.inbound.ArchiveTaskChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EnsureTaskChannelUseCase
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind

class CommunicationTaskChannelsAdapter(
    private val ensure: EnsureTaskChannelUseCase,
    private val archive: ArchiveTaskChannelUseCase,
) : TaskChannels {
    override fun ensure(
        scope: String,
        taskId: String,
        name: String,
    ) {
        communicationCall { ensure.execute(EnsureTaskChannelCommand(taskId, scope, name)) }
    }

    override fun archive(
        scope: String,
        taskId: String,
    ) {
        communicationCall { archive.execute(ArchiveTaskChannelCommand(taskId, scope)) }
    }
}

internal fun <T> communicationCall(block: () -> T): T =
    try {
        block()
    } catch (failure: CommunicationOperationException) {
        val kind =
            when (failure.kind) {
                CommunicationOperationFailureKind.INVALID_INPUT,
                CommunicationOperationFailureKind.PAYLOAD_TOO_LARGE,
                -> TaskOperationFailureKind.INVALID_INPUT

                CommunicationOperationFailureKind.UNAUTHENTICATED -> TaskOperationFailureKind.UNAUTHENTICATED

                CommunicationOperationFailureKind.FORBIDDEN -> TaskOperationFailureKind.FORBIDDEN

                CommunicationOperationFailureKind.NOT_FOUND -> TaskOperationFailureKind.NOT_FOUND

                CommunicationOperationFailureKind.CONFLICT -> TaskOperationFailureKind.CONFLICT

                CommunicationOperationFailureKind.UNAVAILABLE -> TaskOperationFailureKind.UNAVAILABLE
            }
        throw TaskOperationException("TASK_COMMUNICATION_${kind.name}", kind, "Communication operation failed")
    }
