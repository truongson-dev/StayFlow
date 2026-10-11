package com.diid.stayflow.communication.application.command

import java.time.Instant

data class SendAgencyMessageCommand(
    val clientMessageId: String,
    val body: String?,
    val mentionedMembershipIds: Set<String> = emptySet(),
    val attachments: List<MessageUpload> = emptyList(),
)

data class EditAgencyMessageCommand(
    val id: String,
    val body: String?,
    val expectedUpdatedAt: Instant,
)
