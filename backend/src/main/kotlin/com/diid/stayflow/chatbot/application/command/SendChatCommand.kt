package com.diid.stayflow.chatbot.application.command

data class SendChatCommand(
    val accommodationId: String,
    val question: String,
    val conversationId: String?,
    val clientRequestId: String,
)
