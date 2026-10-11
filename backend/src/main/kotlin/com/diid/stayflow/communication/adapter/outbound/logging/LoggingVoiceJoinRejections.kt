package com.diid.stayflow.communication.adapter.outbound.logging

import com.diid.stayflow.communication.application.port.outbound.VoiceJoinRejections
import org.slf4j.LoggerFactory

/** One WARN per refused voice join with the channel, the kind of actor and the failure code; never a name, id of a person or token. */
class LoggingVoiceJoinRejections : VoiceJoinRejections {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        channelId: String,
        actorKind: String,
        code: String,
    ) {
        logger.warn("Voice join refused on channel {} for {}: {}", channelId, actorKind, code)
    }
}
