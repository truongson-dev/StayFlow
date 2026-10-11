package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.command.SubscribeCommunicationStreamCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink

fun interface SubscribeCommunicationStreamUseCase {
    fun execute(
        command: SubscribeCommunicationStreamCommand,
        sink: CommunicationStreamSink,
    )
}

fun interface PulseCommunicationStreamsUseCase {
    fun execute()
}
