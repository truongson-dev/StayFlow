package com.diid.stayflow.communication.adapter.inbound.web.request

import java.time.Instant

data class SendAgencyMessageRequest(
    val clientMessageId: String,
    val body: String? = null,
    val mentionedMembershipIds: Set<String> = emptySet(),
)

data class EditAgencyMessageRequest(
    val body: String?,
    val expectedUpdatedAt: Instant,
)

data class ReadAgencyMessageRequest(
    val messageId: String,
)
