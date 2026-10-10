package com.diid.stayflow.chatbot.application.result

import java.time.Instant

data class ChatCitationResult(
    val actionId: String,
    val type: String,
    val label: String,
    val asOf: Instant,
)

data class ChatMessageResult(
    val id: String,
    val role: String,
    val message: String,
    val status: String,
    val citations: List<ChatCitationResult>,
    val createdAt: Instant,
    val accommodationId: String,
)

data class ChatResult(
    val conversationId: String,
    val status: String,
    val message: String,
    val messageId: String,
    val citations: List<ChatCitationResult>,
    val createdAt: Instant,
    val accommodationId: String,
)

data class ChatConversationResult(
    val id: String,
    val title: String,
    val updatedAt: Instant,
    val pinnedAt: Instant? = null,
)

data class ChatActionResult(
    val type: String,
    val id: String,
    val accommodationId: String,
)

class ChatFailure(
    val code: String,
    val status: Int,
) : RuntimeException(code)

/** Public progress contains no prompts, private arguments, reasoning or tool results. */
enum class ChatProgress { CHECKING, LOOKING_UP, WRITING, VALIDATING }
