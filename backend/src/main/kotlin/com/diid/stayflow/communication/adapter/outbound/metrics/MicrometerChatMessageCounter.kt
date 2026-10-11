package com.diid.stayflow.communication.adapter.outbound.metrics

import com.diid.stayflow.communication.application.port.outbound.ChatMessageCounter
import com.diid.stayflow.shared.infrastructure.metrics.ChatSender
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics

/** `stayflow_chat_messages_total{sender}`, counted after the message's transaction commits. */
class MicrometerChatMessageCounter(
    private val metrics: OperationalMetrics,
) : ChatMessageCounter {
    override fun sent(fromGuest: Boolean) = metrics.chatMessageSent(if (fromGuest) ChatSender.GUEST else ChatSender.STAFF)
}
