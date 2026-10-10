package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.DeleteTaskNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.DeleteTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.TaskNotificationCleanup

class DeleteTaskNotificationsService(
    private val repository: TaskNotificationCleanup,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
) : DeleteTaskNotificationsUseCase {
    override fun execute(command: DeleteTaskNotificationsCommand) =
        boundary.execute {
            work.execute {
                repository.delete(command.accommodationId, command.requestId).forEach {
                    updates.changed(command.accommodationId, NotificationRecipient.staff(it))
                }
            }
        }
}
