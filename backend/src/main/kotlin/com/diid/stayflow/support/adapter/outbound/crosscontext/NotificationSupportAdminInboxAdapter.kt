package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.EnqueueAdminNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAdminNotificationUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.support.application.port.outbound.SupportAdminInbox
import com.diid.stayflow.support.application.port.outbound.SupportAdminNotice
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind

class NotificationSupportAdminInboxAdapter(
    private val enqueue: EnqueueAdminNotificationUseCase,
) : SupportAdminInbox {
    override fun notify(notice: SupportAdminNotice) =
        try {
            enqueue.execute(
                EnqueueAdminNotificationCommand(
                    notice.ticketId,
                    notice.eventId,
                    notice.kind.name,
                    notice.adminIds,
                    notice.title,
                    notice.body,
                    notice.params,
                    notice.accommodationId,
                ),
            )
        } catch (failure: NotificationOperationException) {
            throw SupportFailure(failure.code, SupportFailureKind.valueOf(failure.kind.name), failure.message ?: failure.code)
        }
}
