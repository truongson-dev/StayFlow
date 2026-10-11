package com.diid.stayflow.analytic.adapter.outbound.diflow

import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublisher
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/**
 * Posts one outbox event to DiFlow `POST /api/workflow/events`, idempotent by event ID on the DiFlow side. A rejection
 * keeps DiFlow's `{error, message}` answer, which describes the event's shape and never echoes personal data.
 */
class HttpDiflowEventPublisher(
    baseUrl: String,
    private val accessToken: String,
    private val json: ObjectMapper,
    private val payloads: DiflowEventPayloadMapper = DiflowEventPayloadMapper(),
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build(),
) : ProcessEventPublisher {
    private val endpoint = URI.create(baseUrl.trimEnd('/') + "/api/workflow/events")

    init {
        require(endpoint.scheme in setOf("http", "https") && endpoint.host != null) { "DiFlow base URL must be absolute HTTP(S)" }
        require(accessToken.isNotBlank()) { "DiFlow access token is required" }
    }

    override fun publish(event: ProcessEvent): ProcessEventPublishResult {
        val request =
            HttpRequest
                .newBuilder(endpoint)
                .timeout(Duration.ofSeconds(5))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer $accessToken")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payloads.payload(event))))
                .build()
        val response =
            try {
                http.send(request, HttpResponse.BodyHandlers.ofString())
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                return ProcessEventPublishResult(ProcessEventPublishOutcome.UNAVAILABLE)
            } catch (_: IOException) {
                return ProcessEventPublishResult(ProcessEventPublishOutcome.UNAVAILABLE)
            }
        val outcome = outcome(response.statusCode())
        if (outcome != ProcessEventPublishOutcome.REJECTED) return ProcessEventPublishResult(outcome)
        return ProcessEventPublishResult(outcome, reason(response.statusCode(), response.body()))
    }

    /** `HTTP <status> <error>: <message>` on one line within [ProcessEvent.MAX_FAILURE_REASON]; a body that is not DiFlow's error object leaves the status alone. */
    private fun reason(
        status: Int,
        body: String?,
    ): String {
        val error = runCatching { json.readTree(body.orEmpty()) }.getOrNull()?.takeIf { it.isObject }
        val code = error?.path("error")?.takeIf { it.isTextual }?.asText()
        val message = error?.path("message")?.takeIf { it.isTextual }?.asText()
        val text = "HTTP $status" + code?.let { " $it" }.orEmpty() + message?.let { ": $it" }.orEmpty()
        return text.replace(CONTROL, " ").take(ProcessEvent.MAX_FAILURE_REASON).trimEnd()
    }

    companion object {
        private val CONTROL = Regex("\\p{Cntrl}+")

        /** 401/403 are credential or role problems fixed by operators, so events wait instead of failing. */
        fun outcome(status: Int): ProcessEventPublishOutcome =
            when {
                status == 201 -> ProcessEventPublishOutcome.ACCEPTED
                status == 200 -> ProcessEventPublishOutcome.DUPLICATE
                status in setOf(401, 403, 408, 429) || status >= 500 -> ProcessEventPublishOutcome.RETRYABLE
                status in 400..499 -> ProcessEventPublishOutcome.REJECTED
                else -> ProcessEventPublishOutcome.RETRYABLE
            }
    }
}
