package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import com.diid.stayflow.notification.domain.exception.NotificationFailure

class NotificationBoundary {
    fun <T> execute(block: () -> T): T =
        try {
            block()
        } catch (failure: NotificationFailure) {
            throw NotificationOperationException(
                failure.code,
                NotificationOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            )
        }
}
