package com.diid.stayflow.shared.infrastructure.openrouter

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.ai.chat.model.ChatResponse
import org.springframework.ai.chat.prompt.Prompt
import org.springframework.ai.openai.OpenAiChatModel
import org.springframework.ai.openai.OpenAiChatOptions
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.time.Duration
import java.util.concurrent.TimeUnit

enum class OpenRouterTask { CHATBOT, PMS_DESCRIPTION, PMS_NAVIGATION, DATA_IMPORT }

fun interface OpenRouterChat {
    fun chat(
        task: OpenRouterTask,
        prompt: Prompt,
    ): ChatResponse
}

fun interface OpenRouterSystemOne {
    fun systemOne(
        task: OpenRouterTask,
        model: String,
        body: Map<String, Any>,
    ): JsonNode
}

/** Tasks answered by the structured-answer endpoint; every other task is a chat. */
private val SYSTEM_ONE_TASKS = setOf(OpenRouterTask.PMS_NAVIGATION, OpenRouterTask.DATA_IMPORT)

class OpenRouterFailure : RuntimeException("OpenRouter provider unavailable")

/** Technical provider client only. Prompts, tool authorization and budgets belong to callers. */
class OpenRouterClient(
    baseUrl: String,
    private val apiKey: String,
    private val mapper: ObjectMapper,
) : OpenRouterChat,
    OpenRouterSystemOne {
    private val base = URI(baseUrl.trimEnd('/'))
    private val logger = LoggerFactory.getLogger(OpenRouterClient::class.java)

    init {
        require(apiKey.isNotBlank()) { "OpenRouter API key required" }
        require(
            base.isAbsolute && base.host != null && base.userInfo == null && base.query == null && base.fragment == null &&
                (base.scheme == "https" || (base.scheme == "http" && base.host in setOf("127.0.0.1", "localhost", "[::1]"))),
        ) {
            "OpenRouter requires an HTTPS base URL (HTTP loopback is allowed for fixtures)"
        }
    }

    private val chatClient =
        OpenAiChatModel
            .builder()
            .options(
                OpenAiChatOptions
                    .builder()
                    .baseUrl(base.toString())
                    .apiKey(apiKey)
                    .timeout(Duration.ofSeconds(45))
                    .maxRetries(0)
                    .store(false)
                    .build(),
            ).build()
    private val http =
        HttpClient
            .newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build()

    override fun chat(
        task: OpenRouterTask,
        prompt: Prompt,
    ): ChatResponse {
        require(task !in SYSTEM_ONE_TASKS)
        val options = prompt.options as? OpenAiChatOptions ?: error("OpenRouter chat options required")
        require(!options.model.isNullOrBlank())
        val builder = options.mutate().store(false)
        // One model policy for every consumer. Unknown models retain provider defaults.
        if (options.model == "deepseek/deepseek-v4.1-flash-1017") {
            builder.extraBody(options.extraBody.orEmpty() + ("reasoning" to mapOf("enabled" to false)))
        }
        val response =
            try {
                chatClient.call(Prompt(prompt.instructions, builder.build()))
            } catch (_: Exception) {
                throw OpenRouterFailure()
            }
        record(task, OpenRouterUsage.fromChat(response))
        return response
    }

    override fun systemOne(
        task: OpenRouterTask,
        model: String,
        body: Map<String, Any>,
    ): JsonNode {
        require(task in SYSTEM_ONE_TASKS)
        require(model.isNotBlank())
        val reader = LimitedOpenRouterBody()
        val request =
            HttpRequest
                .newBuilder(URI("$base/systemone"))
                .timeout(Duration.ofSeconds(30))
                .header("Authorization", "Bearer $apiKey")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body + ("model" to model))))
                .build()
        val pending = http.sendAsync(request) { reader }
        val response =
            try {
                val received = pending.get(30, TimeUnit.SECONDS)
                if (received.statusCode() != 200) throw OpenRouterFailure()
                mapper.readTree(received.body()) ?: throw OpenRouterFailure()
            } catch (_: Exception) {
                reader.cancel()
                pending.cancel(true)
                throw OpenRouterFailure()
            }
        record(task, OpenRouterUsage.from(response))
        return response
    }

    private fun record(
        task: OpenRouterTask,
        usage: OpenRouterUsage,
    ) {
        logger.info(
            "OPENROUTER_USAGE task={} model={} input_tokens={} output_tokens={} cost_usd={}",
            task,
            usage.model,
            usage.inputTokens,
            usage.outputTokens,
            usage.costUsd,
        )
    }
}
