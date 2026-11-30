package com.diid.stayflow.chatbot.adapter.inbound.web

import com.diid.stayflow.chatbot.adapter.inbound.web.exception.ChatErrorResponse
import com.diid.stayflow.chatbot.adapter.inbound.web.request.ChatConversationRequest
import com.diid.stayflow.chatbot.adapter.inbound.web.request.ChatRequest
import com.diid.stayflow.chatbot.application.command.SendChatCommand
import com.diid.stayflow.chatbot.application.port.inbound.ChatUseCase
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletResponse
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.io.IOException

@RestController
@RequestMapping("/api/ai/accommodations/{accommodationId}/chat")
@ConditionalOnProperty(name = ["stayflow.chatbot.enabled"], havingValue = "true")
class ChatController(
    private val chat: ChatUseCase,
    private val mapper: ObjectMapper,
) {
    @PostMapping fun send(
        @PathVariable accommodationId: String,
        @RequestBody request: ChatRequest,
    ) = chat.send(SendChatCommand(accommodationId, request.question, request.conversationId, request.clientRequestId))

    /** Stream progress immediately, but never publish model drafts before output checks and commit.
     * Runs on the request thread so existing identity/session checks retain their security context.
     * Disconnects stop delivery, not accounting/commit; the same request key can replay the result.
     */
    @PostMapping("/stream", produces = ["text/event-stream"])
    fun stream(
        @PathVariable accommodationId: String,
        @RequestBody request: ChatRequest,
        response: HttpServletResponse,
    ) {
        chat.checkAccess(accommodationId)
        response.characterEncoding = "UTF-8"
        response.contentType = "text/event-stream"
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Accel-Buffering", "no")
        var connected = true

        fun event(
            name: String,
            value: Any,
        ) {
            if (!connected) return
            try {
                response.writer.write("event: $name\ndata: ${mapper.writeValueAsString(value)}\n\n")
                response.writer.flush()
                if (response.writer.checkError()) connected = false
            } catch (_: IOException) {
                connected = false
            }
        }
        try {
            val result =
                chat.send(SendChatCommand(accommodationId, request.question, request.conversationId, request.clientRequestId)) {
                    event(
                        "progress",
                        mapOf("stage" to it.name),
                    )
                }
            event("answer", result.copy(message = ""))
            // Whole Unicode code points; citations are activated by FE only after the complete result.
            result.message.codePoints().toArray().toList().chunked(96).forEach { part ->
                event("delta", mapOf("text" to String(part.toIntArray(), 0, part.size)))
            }
            event("done", result)
        } catch (failure: Exception) {
            val safe = failure as? ChatFailure ?: ChatFailure("CHAT_UNAVAILABLE", 503)
            event("error", ChatErrorResponse.from(safe))
        }
    }

    @GetMapping("/conversations")
    fun list(
        @PathVariable accommodationId: String,
    ) = chat.conversations(accommodationId)

    @GetMapping("/conversations/{id}")
    fun history(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = chat.history(accommodationId, id)

    @DeleteMapping("/conversations/{id}")
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = chat.delete(accommodationId, id)

    /** The answer is not saved once this returns cancelled=true; false means it finished first and stays. */
    @PostMapping("/requests/{clientRequestId}/cancel")
    fun cancel(
        @PathVariable accommodationId: String,
        @PathVariable clientRequestId: String,
    ) = mapOf("cancelled" to chat.cancel(accommodationId, clientRequestId))

    @PatchMapping("/conversations/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: ChatConversationRequest,
    ) = chat.update(accommodationId, id, request.title, request.pinned)

    @GetMapping("/actions/{id}")
    fun action(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = chat.resolve(accommodationId, id)

    @GetMapping("/usage")
    fun usage(
        @PathVariable accommodationId: String,
    ) = mapOf(
        "percent" to chat.usagePercent(accommodationId),
        "pending" to chat.usagePending(accommodationId),
    )
}
