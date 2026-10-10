package com.diid.stayflow.notification.application.port.outbound

import com.diid.stayflow.notification.application.result.NotificationStreamEvent
import com.diid.stayflow.notification.domain.model.NotificationRecipient

interface NotificationStreamSink {
    fun send(event: NotificationStreamEvent)

    fun close()

    /** Must invoke immediately if already closed, so a disconnect before registration cannot leak. */
    fun onClose(action: () -> Unit)
}

interface NotificationStreamSubscribers {
    /** Registers and sends the initial refresh atomically with respect to publication and disconnect; null [accommodationId] is the Admin or Agency inbox. */
    fun register(
        accommodationId: String?,
        recipient: NotificationRecipient,
        sink: NotificationStreamSink,
    )

    fun refreshAll()
}
