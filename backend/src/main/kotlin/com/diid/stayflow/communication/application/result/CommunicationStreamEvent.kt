package com.diid.stayflow.communication.application.result

/** Streams invalidate a channel snapshot; message contents are fetched through the read API. */
data class CommunicationStreamEvent(
    val channelId: String,
)
