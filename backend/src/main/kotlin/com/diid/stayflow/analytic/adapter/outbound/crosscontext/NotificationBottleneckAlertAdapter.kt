package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertNotifier
import com.diid.stayflow.analytic.application.port.outbound.BottleneckAlertRecipients
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.notification.application.command.EnqueueProcessNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueProcessNotificationUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException
import java.time.Instant

class NotificationBottleneckAlertAdapter(
    private val enqueue: EnqueueProcessNotificationUseCase,
) : BottleneckAlertNotifier {
    override fun notify(
        accommodationId: String,
        processId: String,
        eventId: String,
        recipients: BottleneckAlertRecipients,
        title: String,
        body: String,
        expiresAt: Instant,
        params: Map<String, Any>,
    ) = try {
        enqueue.execute(
            EnqueueProcessNotificationCommand(
                accommodationId,
                processId,
                eventId,
                "PROCESS_BOTTLENECK",
                setOf(recipients.ownerId),
                recipients.staffIds,
                title,
                body,
                expiresAt,
                params,
            ),
        )
    } catch (failure: NotificationOperationException) {
        throw AnalyticFailure(failure.code, AnalyticFailureKind.valueOf(failure.kind.name), failure.message ?: failure.code)
    }
}
