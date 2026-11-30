package com.diid.stayflow.communication.application.port.outbound

fun interface CommunicationStreamPublisher {
    fun publish(
        accommodationId: String,
        channelId: String,
    )
}
