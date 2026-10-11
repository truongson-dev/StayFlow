package com.diid.stayflow.communication.application.command

import com.diid.stayflow.communication.application.command.CommunicationActorInput

/** A hotel was just created; its default channels join the creating transaction. */
data class ProvisionDefaultChannelsCommand(
    val accommodationId: String,
)

data class EnsureTaskChannelCommand(
    val taskId: String,
    val accommodationId: String,
    val name: String,
)

data class ArchiveTaskChannelCommand(
    val taskId: String,
    val accommodationId: String,
)

data class CreateChannelCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val name: String,
    val description: String? = null,
    val sortOrder: Int = 0,
)

data class UpdateChannelCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val name: String,
    val description: String?,
    val sortOrder: Int,
)

data class ChannelCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
)

data class MessageUpload(
    val content: ByteArray,
    val mediaType: String?,
    val originalFilename: String?,
)

data class SendMessageCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val clientMessageId: String,
    val body: String?,
    val attachments: List<MessageUpload> = emptyList(),
)

data class EditMessageCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val messageId: String,
    val body: String?,
)
