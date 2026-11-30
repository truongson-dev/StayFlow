package com.diid.stayflow.chatbot.application.port.outbound

import com.diid.stayflow.chatbot.application.result.ChatConversationResult
import com.diid.stayflow.chatbot.domain.model.AnswerDraft
import com.diid.stayflow.chatbot.domain.model.ChatCommit
import com.diid.stayflow.chatbot.domain.model.ChatHotel
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.ConversationSnapshot
import com.diid.stayflow.chatbot.domain.model.ModelMessage
import com.diid.stayflow.chatbot.domain.model.ModelReply
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.RequestLease
import com.diid.stayflow.chatbot.domain.model.StoredMessage
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolEvidence
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import java.time.LocalDate

interface ChatAccess {
    fun current(accommodationId: String): ChatScope

    fun allowed(
        scope: ChatScope,
        permission: String,
    ): Boolean
}

interface ChatReadTools {
    fun definitions(): List<ToolDefinition>

    fun read(
        scope: ChatScope,
        call: ToolInvocation,
        bindings: List<PrivateBinding> = emptyList(),
    ): ToolEvidence

    /** The hotel's business date, so "today", "yesterday" or "this month" resolve without a lookup. */
    fun hotelDate(scope: ChatScope): LocalDate? = null

    /** The hotel's name and public contacts; every member of the hotel may see them. */
    fun hotel(scope: ChatScope): ChatHotel? = null
}

interface ChatModelPort {
    val provider: String
    val model: String

    fun call(
        messages: List<ModelMessage>,
        tools: List<ToolDefinition>,
        maxOutputTokens: Int,
    ): ModelReply

    fun draft(text: String): AnswerDraft
}

interface ChatStore {
    fun claim(
        scope: ChatScope,
        clientRequestId: String,
        conversationId: String?,
        question: String,
    ): RequestLease

    fun load(
        scope: ChatScope,
        conversationId: String,
    ): ConversationSnapshot

    fun list(scope: ChatScope): List<ChatConversationResult>

    fun references(
        scope: ChatScope,
        messageId: String,
    ): List<ChatReference>

    fun action(
        scope: ChatScope,
        actionId: String,
    ): ChatReference

    fun replay(
        scope: ChatScope,
        messageId: String,
    ): Pair<ConversationSnapshot, StoredMessage>

    fun commit(commit: ChatCommit): StoredMessage

    fun fail(
        scope: ChatScope,
        lease: RequestLease,
    )

    fun delete(
        scope: ChatScope,
        conversationId: String,
    )

    /** False when the request already finished (its answer is kept) or is not this actor's. */
    fun cancel(
        scope: ChatScope,
        clientRequestId: String,
    ): Boolean

    /** A null field is left as it is. */
    fun update(
        scope: ChatScope,
        conversationId: String,
        title: String?,
        pinned: Boolean?,
    )
}

interface ChatTokenLedger {
    fun reserve(
        scope: ChatScope,
        lease: RequestLease,
        phase: String,
        provider: String,
        model: String,
        tokens: Long,
    ): String

    /** Unknown usage must remain charged at its reservation until reconciled. */
    fun settle(
        callId: String,
        input: Long?,
        output: Long?,
    )

    fun usagePercent(scope: ChatScope): Int

    fun usagePending(scope: ChatScope): Boolean = false
}
