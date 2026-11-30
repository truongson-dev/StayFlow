package com.diid.stayflow.shared.infrastructure.openrouter

import com.fasterxml.jackson.databind.JsonNode
import com.openai.models.completions.CompletionUsage
import org.springframework.ai.chat.model.ChatResponse
import java.io.ByteArrayOutputStream
import java.net.http.HttpResponse
import java.nio.ByteBuffer
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionStage
import java.util.concurrent.Flow

/** Provider-reported billing only; absent values remain unknown, never estimated as zero. */
data class OpenRouterUsage(
    val model: String?,
    val inputTokens: Long?,
    val outputTokens: Long?,
    val costUsd: java.math.BigDecimal?,
) {
    companion object {
        fun fromChat(response: ChatResponse): OpenRouterUsage {
            val native = response.metadata.usage?.nativeUsage as? CompletionUsage
            return OpenRouterUsage(
                response.metadata.model?.takeIf { it.matches(Regex("[a-zA-Z0-9/._~-]{1,120}")) },
                native
                    ?._promptTokens()
                    ?.asKnown()
                    ?.orElse(null)
                    ?.takeIf { it >= 0 },
                native
                    ?._completionTokens()
                    ?.asKnown()
                    ?.orElse(null)
                    ?.takeIf { it >= 0 },
                native
                    ?._additionalProperties()
                    ?.get("cost")
                    ?.asNumber()
                    ?.orElse(null)
                    ?.toString()
                    ?.toBigDecimalOrNull()
                    ?.takeIf { it.signum() >= 0 },
            )
        }

        fun from(response: JsonNode): OpenRouterUsage {
            val usage = response.path("usage")

            fun tokens(
                primary: String,
                fallback: String,
            ): Long? {
                val value = usage.get(primary) ?: usage.path(fallback)
                return value.takeIf { it.isIntegralNumber && it.canConvertToLong() && it.asLong() >= 0 }?.asLong()
            }
            return OpenRouterUsage(
                response.path("model").asText().takeIf { it.matches(Regex("[a-zA-Z0-9/._~-]{1,120}")) },
                tokens("input_tokens", "prompt_tokens"),
                tokens("output_tokens", "completion_tokens"),
                usage.path("cost").takeIf { it.isNumber && it.decimalValue().signum() >= 0 }?.decimalValue(),
            )
        }
    }
}

/** The request timeout covers body completion; response buffering has a hard cap. */
internal class LimitedOpenRouterBody : HttpResponse.BodySubscriber<ByteArray> {
    private val result = CompletableFuture<ByteArray>()
    private val bytes = ByteArrayOutputStream()
    private var subscription: Flow.Subscription? = null

    fun cancel() {
        subscription?.cancel()
        result.cancel(true)
    }

    override fun getBody(): CompletionStage<ByteArray> = result

    override fun onSubscribe(value: Flow.Subscription) {
        subscription = value
        value.request(1)
    }

    override fun onNext(items: List<ByteBuffer>) {
        for (item in items) {
            if (bytes.size().toLong() + item.remaining() > 1_000_000) {
                subscription?.cancel()
                result.completeExceptionally(IllegalStateException("OpenRouter response limit"))
                return
            }
            val chunk = ByteArray(item.remaining())
            item.get(chunk)
            bytes.write(chunk)
        }
        subscription?.request(1)
    }

    override fun onError(error: Throwable) {
        result.completeExceptionally(error)
    }

    override fun onComplete() {
        result.complete(bytes.toByteArray())
    }
}
