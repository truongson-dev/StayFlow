package com.diid.stayflow.chatbot.application.port.inbound

import com.diid.stayflow.chatbot.application.command.SendChatCommand
import com.diid.stayflow.chatbot.application.result.ChatActionResult
import com.diid.stayflow.chatbot.application.result.ChatConversationResult
import com.diid.stayflow.chatbot.application.result.ChatMessageResult
import com.diid.stayflow.chatbot.application.result.ChatProgress
import com.diid.stayflow.chatbot.application.result.ChatResult

interface ChatUseCase {
    fun checkAccess(accommodationId: String)

    fun send(
        command: SendChatCommand,
        progress: (ChatProgress) -> Unit = {},
    ): ChatResult

    fun conversations(accommodationId: String): List<ChatConversationResult>

    fun history(
        accommodationId: String,
        conversationId: String,
    ): List<ChatMessageResult>

    fun resolve(
        accommodationId: String,
        actionId: String,
    ): ChatActionResult

    fun delete(
        accommodationId: String,
        conversationId: String,
    )

    fun cancel(
        accommodationId: String,
        clientRequestId: String,
    ): Boolean

    fun update(
        accommodationId: String,
        conversationId: String,
        title: String?,
        pinned: Boolean?,
    )

    fun usagePercent(accommodationId: String): Int

    fun usagePending(accommodationId: String): Boolean
}
