package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestMessageAlerts
import com.diid.stayflow.task.application.command.AlertGuestMessageCommand
import com.diid.stayflow.task.application.port.inbound.AlertGuestMessageUseCase
import com.diid.stayflow.task.application.result.TaskOperationException

class TaskGuestMessageAlertsAdapter(
    private val alert: AlertGuestMessageUseCase,
) : CommunicationGuestMessageAlerts {
    override fun unanswered(
        accommodationId: String,
        taskId: String,
        messageId: String,
        preview: String,
    ) = try {
        alert.execute(AlertGuestMessageCommand(accommodationId, taskId, messageId, preview))
    } catch (failure: TaskOperationException) {
        throw failure.toCommunicationFailure("Guest message alert could not be recorded")
    }
}
