package com.diid.stayflow.notification.domain.port.outbound

fun interface TaskNotificationCleanup {
    /** Removes task inbox entries and deliveries; returns affected staff IDs. */
    fun delete(
        accommodationId: String,
        requestId: String,
    ): Set<String>
}
