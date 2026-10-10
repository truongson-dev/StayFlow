package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.EnqueueOwnerTicketNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueOwnerTicketNotificationUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.support.application.port.outbound.SupportOwnerInbox
import com.diid.stayflow.support.application.port.outbound.SupportOwnerNotice
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind

class NotificationSupportOwnerInboxAdapter(
    private val enqueue: EnqueueOwnerTicketNotificationUseCase,
) : SupportOwnerInbox {
    override fun notify(notice: SupportOwnerNotice) =
        try {
            enqueue.execute(
                EnqueueOwnerTicketNotificationCommand(
                    notice.accommodationId,
                    notice.ownerId,
                    notice.ticketId,
                    notice.eventId,
                    notice.kind.name,
                    notice.title,
                    notice.body,
                    notice.params,
                ),
            )
        } catch (failure: NotificationOperationException) {
            throw SupportFailure(failure.code, SupportFailureKind.valueOf(failure.kind.name), failure.message ?: failure.code)
        }
}
