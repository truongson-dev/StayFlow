package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.port.outbound.PushNotificationDeliveryPolicy
import com.diid.stayflow.notification.application.port.outbound.PushNotificationEligibility
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind

class TaskNotificationEligibilityAdapter(
    private val tasks: ReadTaskNotificationDeliveryPolicyUseCase,
) : PushNotificationEligibility {
    override fun eligible(
        accommodationId: String,
        requestId: String,
        staffId: String,
        kind: String,
    ): Boolean = deliveryPolicy(accommodationId, requestId, staffId, kind).eligible

    override fun deliveryPolicy(
        accommodationId: String,
        requestId: String,
        staffId: String,
        kind: String,
    ): PushNotificationDeliveryPolicy =
        try {
            val result = tasks.execute(ReadTaskNotificationEligibilityQuery(accommodationId, requestId, staffId, kind))
            PushNotificationDeliveryPolicy(result.eligible, result.expiresAt)
        } catch (failure: TaskOperationException) {
            val localKind =
                when (failure.kind) {
                    TaskOperationFailureKind.INVALID_INPUT,
                    TaskOperationFailureKind.PAYLOAD_TOO_LARGE,
                    -> NotificationFailureKind.INVALID_INPUT

                    TaskOperationFailureKind.UNAUTHENTICATED -> NotificationFailureKind.UNAUTHENTICATED

                    TaskOperationFailureKind.FORBIDDEN -> NotificationFailureKind.FORBIDDEN

                    TaskOperationFailureKind.NOT_FOUND -> NotificationFailureKind.NOT_FOUND

                    TaskOperationFailureKind.CONFLICT -> NotificationFailureKind.CONFLICT

                    TaskOperationFailureKind.UNAVAILABLE -> NotificationFailureKind.UNAVAILABLE
                }
            throw NotificationFailure("NOTIFICATION_TASK_${localKind.name}", localKind, "Task notification eligibility is unavailable")
        }
}
