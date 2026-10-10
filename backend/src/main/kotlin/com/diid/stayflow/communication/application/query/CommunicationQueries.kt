package com.diid.stayflow.communication.application.query

import com.diid.stayflow.communication.application.command.CommunicationActorInput

data class ListChannelsQuery(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val afterId: String? = null,
    val limit: Int = 50,
    val taskId: String? = null,
)

data class ListMessagesQuery(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val afterId: String? = null,
    val limit: Int = 50,
)

data class ReadMessageMediaQuery(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val messageId: String,
    val attachmentId: String,
)
