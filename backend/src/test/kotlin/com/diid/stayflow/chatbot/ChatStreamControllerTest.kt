package com.diid.stayflow.chatbot

import com.diid.stayflow.chatbot.adapter.inbound.web.ChatController
import com.diid.stayflow.chatbot.adapter.inbound.web.exception.ChatExceptionHandler
import com.diid.stayflow.chatbot.adapter.inbound.web.request.ChatRequest
import com.diid.stayflow.chatbot.application.command.SendChatCommand
import com.diid.stayflow.chatbot.application.port.inbound.ChatUseCase
import com.diid.stayflow.chatbot.application.result.ChatConversationResult
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.result.ChatMessageResult
import com.diid.stayflow.chatbot.application.result.ChatProgress
import com.diid.stayflow.chatbot.application.result.ChatResult
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse

class ChatStreamControllerTest {
    private val mapper = ObjectMapper().findAndRegisterModules()
    private val question = ChatRequest("Chào bạn", null, "request-1234567890")

    private open class Chat : ChatUseCase {
        override fun checkAccess(accommodationId: String) {}

        override fun send(
            command: SendChatCommand,
            progress: (ChatProgress) -> Unit,
        ): ChatResult {
            progress(ChatProgress.CHECKING)
            progress(ChatProgress.WRITING)
            progress(ChatProgress.VALIDATING)
            return ChatResult(
                "conversation",
                "SUCCESS",
                "Xin chào 👋 ".repeat(30),
                "message",
                emptyList(),
                java.time.Instant.parse("2026-10-27T02:00:00Z"),
                "hotel-a",
            )
        }

        override fun conversations(accommodationId: String) = emptyList<ChatConversationResult>()

        override fun history(
            accommodationId: String,
            conversationId: String,
        ) = emptyList<ChatMessageResult>()

        override fun resolve(
            accommodationId: String,
            actionId: String,
        ) = error("unused")

        override fun delete(
            accommodationId: String,
            conversationId: String,
        ) {}

        override fun cancel(
            accommodationId: String,
            clientRequestId: String,
        ) = false

        override fun update(
            accommodationId: String,
            conversationId: String,
            title: String?,
            pinned: Boolean?,
        ) {}

        override fun usagePercent(accommodationId: String) = 0

        override fun usagePending(accommodationId: String) = false
    }

    @Test fun `stream carries stages then validated unicode answer and terminal result`() {
        val response = MockHttpServletResponse()
        ChatController(Chat(), mapper).stream("hotel", question, response)
        assertEquals("no-store", response.getHeader("Cache-Control"))
        assertEquals("no", response.getHeader("X-Accel-Buffering"))
        val events =
            response.contentAsString.trim().split("\n\n").map { block ->
                block.substringAfter("event: ").substringBefore("\n") to mapper.readTree(block.substringAfter("data: "))
            }
        assertEquals(listOf("progress", "progress", "progress", "answer"), events.take(4).map { it.first })
        assertEquals("done", events.last().first)
        val text = events.filter { it.first == "delta" }.joinToString("") { it.second["text"].asText() }
        assertEquals("Xin chào 👋 ".repeat(30), text)
        assertEquals(text, events.last().second["message"].asText())
    }

    @Test fun `failed output validation emits no draft or citation and no success event`() {
        val response = MockHttpServletResponse()
        val chat =
            object : Chat() {
                override fun send(
                    command: SendChatCommand,
                    progress: (ChatProgress) -> Unit,
                ): ChatResult {
                    progress(ChatProgress.VALIDATING)
                    throw ChatFailure("CHAT_UNSAFE_OUTPUT", 422)
                }
            }
        ChatController(chat, mapper).stream("hotel", question, response)
        assertTrue(response.contentAsString.contains("CHAT_UNSAFE_OUTPUT"))
        assertFalse(response.contentAsString.contains("event: delta"))
        assertFalse(response.contentAsString.contains("event: answer"))
        assertFalse(response.contentAsString.contains("event: done"))
    }

    @Test fun `failures return the same safe explanation over JSON and SSE`() {
        for ((code, status) in listOf(
            "CHAT_TOOL_LIMIT" to 422,
            "CHAT_QUOTA_EXCEEDED" to 429,
            "CHAT_MODEL_UNAVAILABLE" to 503,
            "CHAT_TOOL_DENIED" to 403,
            "CHAT_INVALID_OUTPUT" to 422,
        )) {
            val error = ChatFailure(code, status)
            val json = ChatExceptionHandler().failure(error)
            val response = MockHttpServletResponse()
            val chat =
                object : Chat() {
                    override fun send(
                        command: SendChatCommand,
                        progress: (ChatProgress) -> Unit,
                    ): ChatResult = throw error
                }
            ChatController(chat, mapper).stream("hotel", question, response)
            val event = mapper.readTree(response.contentAsString.substringAfter("data: ").trim())
            assertEquals(status, json.statusCode.value())
            assertEquals(code, event["code"].asText())
            assertEquals(json.body!!.message, event["message"].asText())
            assertTrue(event["message"].asText().isNotBlank())
            assertFalse(response.contentAsString.contains("event: done"))
            assertFalse(response.contentAsString.contains("event: delta"))
        }
    }

    @Test fun `unexpected stream failure exposes neither exception nor successful answer`() {
        val response = MockHttpServletResponse()
        val chat =
            object : Chat() {
                override fun send(
                    command: SendChatCommand,
                    progress: (ChatProgress) -> Unit,
                ): ChatResult = throw IllegalStateException("private SQL provider text")
            }
        ChatController(chat, mapper).stream("hotel", question, response)
        assertTrue(response.contentAsString.contains("CHAT_UNAVAILABLE"))
        assertTrue(response.contentAsString.contains("message"))
        assertFalse(response.contentAsString.contains("private"))
        assertFalse(response.contentAsString.contains("event: done"))
        val unknown = ChatExceptionHandler().failure(ChatFailure("private unknown code", 503)).body!!
        assertEquals("CHAT_UNAVAILABLE", unknown.code)
        assertFalse(unknown.message.contains("private"))
    }

    @Test fun `unauthorized request cannot start a stream`() {
        val response = MockHttpServletResponse()
        val chat =
            object : Chat() {
                override fun checkAccess(accommodationId: String): Unit = throw ChatFailure("CHAT_FORBIDDEN", 403)
            }
        assertThrows(ChatFailure::class.java) { ChatController(chat, mapper).stream("hotel", question, response) }
        assertEquals("", response.contentAsString)
        assertNull(response.getHeader("X-Accel-Buffering"))
    }
}
