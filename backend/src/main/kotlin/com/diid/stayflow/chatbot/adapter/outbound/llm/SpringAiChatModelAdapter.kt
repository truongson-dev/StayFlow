package com.diid.stayflow.chatbot.adapter.outbound.llm

import com.diid.stayflow.chatbot.application.port.outbound.ChatModelPort
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.service.ChatLimits
import com.diid.stayflow.chatbot.domain.model.AnswerDraft
import com.diid.stayflow.chatbot.domain.model.ModelMessage
import com.diid.stayflow.chatbot.domain.model.ModelReply
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterChat
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterTask
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.ai.chat.messages.AssistantMessage
import org.springframework.ai.chat.messages.SystemMessage
import org.springframework.ai.chat.messages.ToolResponseMessage
import org.springframework.ai.chat.messages.UserMessage
import org.springframework.ai.chat.prompt.Prompt
import org.springframework.ai.openai.OpenAiChatOptions
import org.springframework.ai.tool.ToolCallback

/** Spring AI 2 returns tool calls without executing them. The application owns auth, budget and each loop. */
class SpringAiChatModelAdapter(
    override val model: String,
    private val client: OpenRouterChat,
    mapper: ObjectMapper,
) : ChatModelPort {
    override val provider = "openrouter"
    private val json = mapper.copy().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)

    override fun call(
        messages: List<ModelMessage>,
        tools: List<ToolDefinition>,
        maxOutputTokens: Int,
    ): ModelReply {
        val converted =
            messages.map { message ->
                when (message.role) {
                    "system" -> {
                        SystemMessage(message.text)
                    }

                    "user" -> {
                        UserMessage(message.text)
                    }

                    "assistant" -> {
                        AssistantMessage
                            .builder()
                            .content(message.text)
                            .toolCalls(
                                message.calls.map {
                                    AssistantMessage.ToolCall(it.id, "function", it.name, json.writeValueAsString(it.arguments))
                                },
                            ).build()
                    }

                    "tool" -> {
                        ToolResponseMessage
                            .builder()
                            .responses(
                                listOf(
                                    ToolResponseMessage.ToolResponse(
                                        requireNotNull(message.callId),
                                        requireNotNull(message.toolName),
                                        message.text,
                                    ),
                                ),
                            ).build()
                    }

                    else -> {
                        throw ChatFailure("CHAT_INVALID_CONTEXT", 422)
                    }
                }
            }
        val callbacks =
            tools.map { definition ->
                object : ToolCallback {
                    override fun getToolDefinition() =
                        org.springframework.ai.tool.definition.ToolDefinition
                            .builder()
                            .name(
                                definition.name,
                            ).description(definition.description)
                            .inputSchema(definition.schema)
                            .build()

                    override fun call(input: String): String = throw IllegalStateException("Automatic tool execution is disabled")
                }
            }
        val builder =
            OpenAiChatOptions
                .builder()
                .model(
                    model,
                ).maxTokens(maxOutputTokens)
                .parallelToolCalls(false)
                .store(false)
                .toolCallbacks(callbacks)
        if (tools.isNotEmpty() ||
            messages.any { it.role == "tool" }
        ) {
            builder.outputSchema(
                """{"type":"object","properties":{"message":{"type":"string"},"sources":{"type":"array","items":{"type":"string"}}},"required":["message","sources"],"additionalProperties":false}""",
            )
        }
        // HOTEL_READ must fetch fresh evidence; social/clarification calls carry no tools.
        if (tools.isNotEmpty()) builder.toolChoice(if (messages.none { it.role == "tool" }) "required" else "auto")
        val options = builder.build()
        val response = client.chat(OpenRouterTask.CHATBOT, Prompt(converted, options))
        val output = response.result?.output ?: throw ChatFailure("CHAT_EMPTY_MODEL_RESPONSE", 503)
        val usage = response.metadata.usage
        val calls =
            output.toolCalls.map { call ->
                if (!call.id().matches(Regex("[a-zA-Z0-9_-]{1,100}")) ||
                    call.arguments().length > ChatLimits.TOOL_ARGUMENTS_MAX_CHARS
                ) {
                    throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                }
                val args = json.readTree(call.arguments())
                if (!args.isObject || args.size() > ChatLimits.TOOL_ARGUMENTS_MAX_FIELDS ||
                    args.fields().asSequence().any { !it.value.isTextual }
                ) {
                    throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                }
                ToolInvocation(call.id(), call.name(), args.fields().asSequence().associate { it.key to it.value.asText() })
            }
        // No usage from the provider is unknown, not free. Some clients expose absent usage as zero.
        val input = usage?.promptTokens?.toLong()?.takeIf { it > 0 }
        val outputTokens = usage?.completionTokens?.toLong()?.takeIf { it >= 0 && input != null }
        return ModelReply(output.text.orEmpty(), calls, input, outputTokens)
    }

    override fun draft(text: String): AnswerDraft {
        if (text.isBlank() || text.length > ChatLimits.MODEL_JSON_MAX_CHARS) throw ChatFailure("CHAT_INVALID_OUTPUT", 422)
        val node =
            try {
                json.readTree(text)
            } catch (_: Exception) {
                throw ChatFailure("CHAT_INVALID_OUTPUT", 422)
            }
        if (node == null || !node.isObject || node.fieldNames().asSequence().toSet() != setOf("message", "sources") ||
            !node.path("message").isTextual ||
            node.path("message").asText().isBlank() ||
            !node.path("sources").isArray ||
            node.path("sources").size() > ChatLimits.MAX_SOURCES ||
            node.path("sources").any { !it.isTextual }
        ) {
            throw ChatFailure("CHAT_INVALID_OUTPUT", 422)
        }
        return AnswerDraft(node["message"].asText(), node["sources"].map { it.asText() })
    }
}
