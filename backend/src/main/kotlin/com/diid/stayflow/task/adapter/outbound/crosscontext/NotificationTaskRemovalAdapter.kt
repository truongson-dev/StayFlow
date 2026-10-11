package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.DeleteTaskNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.DeleteTaskNotificationsUseCase
import com.diid.stayflow.task.application.port.outbound.TaskNotificationRemoval

class NotificationTaskRemovalAdapter(
    private val delete: DeleteTaskNotificationsUseCase,
) : TaskNotificationRemoval {
    override fun remove(
        scope: String,
        taskId: String,
    ) = notificationCall { delete.execute(DeleteTaskNotificationsCommand(scope, taskId)) }
}
