package com.diid.stayflow.communication.application.port.outbound

import com.diid.stayflow.communication.application.result.CommunicationStreamEvent

interface CommunicationStreamSink {
    fun send(event: CommunicationStreamEvent)

    fun close()

    /** Must invoke immediately if already closed, so a disconnect before registration cannot leak. */
    fun onClose(action: () -> Unit)
}

interface CommunicationStreamSubscribers {
    /** Registers and sends the initial refresh atomically with respect to publication and disconnect. */
    fun register(
        accommodationId: String,
        channelId: String,
        sink: CommunicationStreamSink,
    )

    fun refreshAll()
}
