package com.diid.stayflow.chatbot.adapter.inbound.web.request

import com.fasterxml.jackson.annotation.JsonProperty

data class ChatRequest(
    val question: String,
    @param:JsonProperty("conversation_id") val conversationId: String? = null,
    @param:JsonProperty("client_request_id") val clientRequestId: String,
)

data class ChatConversationRequest(
    val title: String? = null,
    val pinned: Boolean? = null,
)
