package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.CancelTaskNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.CancelTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepository
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import java.time.Clock

/**
 * A task moved on: its pending pushes stop, and its offers ([Notification.TASK_OFFER_KINDS]) are resolved for every
 * recipient, so a claimed, finished or cancelled task no longer counts as unread in the pool's inboxes. Opening a
 * resolved offer still shows the task's current state. Without [CancelTaskNotificationsCommand.kinds] every kind of the
 * task is concerned. A finished task ([CancelTaskNotificationsCommand.finished]) resolves
 * [Notification.TASK_FINISHED_KINDS]: its hand-over and return notices are no longer news either.
 */
class CancelTaskNotificationsService(
    private val repository: PushRepository,
    private val inbox: NotificationInboxRepository,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
) : CancelTaskNotificationsUseCase {
    override fun execute(command: CancelTaskNotificationsCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                repository.cancel(command.accommodationId, command.requestId, command.kinds, now)
                val resolved =
                    when {
                        command.finished -> Notification.TASK_FINISHED_KINDS
                        command.kinds.isEmpty() -> Notification.TASK_OFFER_KINDS
                        else -> command.kinds intersect Notification.TASK_OFFER_KINDS
                    }
                inbox.resolveTask(command.accommodationId, command.requestId, resolved, now).forEach {
                    updates.changed(command.accommodationId, NotificationRecipient.staff(it))
                }
            }
        }
}
