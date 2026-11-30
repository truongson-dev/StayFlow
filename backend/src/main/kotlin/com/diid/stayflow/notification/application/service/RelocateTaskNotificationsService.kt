package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.RelocateTaskNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.RelocateTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepository

/**
 * B39 room move: a task that followed its guest to another room keeps its notices, which name the new room from now on
 * (an offer still waiting, a hand-over, a reminder alike), so nobody walks to the room the guest left. Nothing is pushed
 * again; a push still pending carries the new room, and each changed inbox refreshes.
 */
class RelocateTaskNotificationsService(
    private val inbox: NotificationInboxRepository,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
) : RelocateTaskNotificationsUseCase {
    override fun execute(command: RelocateTaskNotificationsCommand) =
        boundary.execute {
            work.execute {
                inbox.relocateTask(command.accommodationId, command.requestId, command.roomCode).forEach {
                    updates.changed(command.accommodationId, NotificationRecipient.staff(it))
                }
            }
        }
}
