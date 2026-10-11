package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink

fun interface SubscribeAgencyConversationUseCase {
    fun execute(
        token: String,
        sink: CommunicationStreamSink,
    )
}
