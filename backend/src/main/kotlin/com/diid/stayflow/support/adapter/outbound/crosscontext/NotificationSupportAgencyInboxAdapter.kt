package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.EnqueueAgencyNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.support.application.port.outbound.SupportAgencyInbox
import com.diid.stayflow.support.application.port.outbound.SupportAgencyNotice
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind

class NotificationSupportAgencyInboxAdapter(
    private val enqueue: EnqueueAgencyNotificationUseCase,
) : SupportAgencyInbox {
    override fun notify(notice: SupportAgencyNotice) =
        try {
            enqueue.execute(
                EnqueueAgencyNotificationCommand(
                    notice.agencyIds,
                    notice.eventId,
                    notice.kind.name,
                    notice.title,
                    notice.body,
                    notice.targetId,
                    notice.accommodationId,
                    notice.capability?.permission,
                    notice.params,
                ),
            )
        } catch (failure: NotificationOperationException) {
            throw SupportFailure(failure.code, SupportFailureKind.valueOf(failure.kind.name), failure.message ?: failure.code)
        }
}
