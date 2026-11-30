package com.diid.stayflow.analytic.adapter.outbound.diflow

import com.diid.stayflow.analytic.application.port.outbound.ProcessActivityListener
import com.diid.stayflow.analytic.application.port.outbound.ProcessInsightSource
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessCase
import com.diid.stayflow.analytic.domain.model.ProcessCaseStep
import com.diid.stayflow.analytic.domain.model.ProcessDetection
import com.diid.stayflow.analytic.domain.model.TransitionDetection
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/**
 * Reads DiFlow's analysis back. DiFlow knows an accommodation as a tenant, and every request names one, so this
 * installation never receives another accommodation's cases.
 */
class HttpDiflowInsightSource(
    baseUrl: String,
    private val accessToken: String,
    private val json: ObjectMapper,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build(),
) : ProcessInsightSource {
    private val base = baseUrl.trimEnd('/')
    private val log = System.getLogger(HttpDiflowInsightSource::class.java.name)

    init {
        require(
            URI.create(base).let { it.scheme in setOf("http", "https") && it.host != null },
        ) { "DiFlow base URL must be absolute HTTP(S)" }
        require(accessToken.isNotBlank()) { "DiFlow access token is required" }
    }

    override fun detection(
        processId: String,
        accommodationId: String,
    ): ProcessDetection? =
        try {
            val response =
                http.send(
                    request(
                        "/api/optimization/bottleneck/${encode(processId)}/detection",
                        accommodationId,
                    ).timeout(Duration.ofSeconds(5)).build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
            if (response.statusCode() ==
                200
            ) {
                detection(json.readTree(response.body()))
            } else {
                unavailable("detection answered ${response.statusCode()}")
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            null
        } catch (failure: Exception) {
            unavailable("detection failed: $failure")
        }

    override fun activity(
        processId: String,
        accommodationId: String,
    ): ProcessActivity? =
        try {
            val response =
                http.send(
                    request("/api/monitor/live/${encode(processId)}", accommodationId).timeout(Duration.ofSeconds(5)).build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
            if (response.statusCode() ==
                200
            ) {
                activity(json.readTree(response.body()))
            } else {
                unavailable("live snapshot answered ${response.statusCode()}")
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            null
        } catch (failure: Exception) {
            unavailable("live snapshot failed: $failure")
        }

    override fun watch(
        processId: String,
        accommodationId: String,
        listener: ProcessActivityListener,
    ): AutoCloseable {
        val request =
            request(
                "/api/monitor/live/${encode(processId)}/stream",
                accommodationId,
            ).header("Accept", "text/event-stream").build()
        val reader =
            // The listener serializes SSE through Spring/Jackson too; it must not pin a JDK 21 carrier.
            Thread.ofPlatform().daemon().name("analytic-diflow-stream").start {
                try {
                    val response = http.send(request, HttpResponse.BodyHandlers.ofLines())
                    response.body().use { lines ->
                        if (response.statusCode() !=
                            200
                        ) {
                            log.log(System.Logger.Level.WARNING, "DiFlow live stream answered ${response.statusCode()}")
                        } else {
                            lines.forEach { line ->
                                when {
                                    line.startsWith("data:") -> listener.activity(activity(json.readTree(line.substring(5))))
                                    line.startsWith(":") -> listener.idle()
                                }
                            }
                        }
                    }
                } catch (_: InterruptedException) {
                } catch (failure: Exception) {
                    log.log(System.Logger.Level.WARNING, "DiFlow live stream failed: $failure")
                }
                listener.lost()
            }
        return AutoCloseable(reader::interrupt)
    }

    private fun request(
        path: String,
        accommodationId: String,
    ) = HttpRequest
        .newBuilder(URI.create("$base$path?tenant_id=${encode(accommodationId)}"))
        .header("Authorization", "Bearer $accessToken")
        .GET()

    private fun encode(value: String) = URLEncoder.encode(value, Charsets.UTF_8).replace("+", "%20")

    private fun <T> unavailable(reason: String): T? {
        log.log(System.Logger.Level.WARNING, "DiFlow $reason")
        return null
    }

    private fun activity(snapshot: JsonNode) =
        ProcessActivity(
            snapshot
                .path("active_tasks")
                .fields()
                .asSequence()
                .associate { it.key to it.value.asInt() },
            snapshot.path("tokens").map { case ->
                ProcessCase(
                    case.path("case_id").asText(),
                    case.path("status").asText(),
                    case.path("last_sequence").asLong(),
                    case.path("steps").map { step ->
                        ProcessCaseStep(
                            step.path("element_id").asText(),
                            step.path("sequence").asLong(),
                            step.path("incoming_flow_ids").map(JsonNode::asText),
                            step.path("status").asText(),
                            step.path("entered_at").asText(),
                        )
                    },
                )
            },
        )

    private fun detection(body: JsonNode) =
        ProcessDetection(
            body.path("process_version").asInt(),
            body.path("unlocked").asBoolean(),
            body.path("finished_cases").asInt(),
            body.path("required_cases").asInt(),
            body.path("transitions").map { row ->
                TransitionDetection(
                    row.path("from_activity_id").textValue(),
                    row.path("activity_id").asText(),
                    row.path("status").asText(),
                    row.path("score").takeIf(JsonNode::isNumber)?.asDouble(),
                    row.path("confidence").asDouble(),
                    row.path("current_count").asInt(),
                    row.path("baseline_count").asInt(),
                    row.path("current_median").asDouble(),
                    row.path("baseline_median").asDouble(),
                    row.path("slowdown_ratio").takeIf(JsonNode::isNumber)?.asDouble(),
                    row.path("delayed_count").takeIf(JsonNode::isNumber)?.asInt(),
                    row.path("reasons").map(JsonNode::asText),
                )
            },
        )
}
