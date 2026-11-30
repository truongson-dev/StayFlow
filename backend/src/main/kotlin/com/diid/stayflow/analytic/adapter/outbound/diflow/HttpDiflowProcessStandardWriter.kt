package com.diid.stayflow.analytic.adapter.outbound.diflow

import com.diid.stayflow.analytic.application.command.ProcessStandardMode
import com.diid.stayflow.analytic.application.command.UpdateProcessStandardCommand
import com.diid.stayflow.analytic.application.port.outbound.ProcessStandardWriter
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** Writes one step's standard setting to DiFlow for this hotel's tenant. */
class HttpDiflowProcessStandardWriter(
    baseUrl: String,
    private val accessToken: String,
    private val json: ObjectMapper,
    private val clientSource: String,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build(),
) : ProcessStandardWriter {
    private val base = baseUrl.trimEnd('/')
    private val log = System.getLogger(HttpDiflowProcessStandardWriter::class.java.name)

    init {
        require(URI.create(base).let { it.scheme in setOf("http", "https") && it.host != null })
        require(accessToken.isNotBlank() && clientSource.isNotBlank())
    }

    override fun write(
        command: UpdateProcessStandardCommand,
        actorId: String,
    ) {
        val manual = command.mode == ProcessStandardMode.MANUAL
        val body =
            linkedMapOf<String, Any?>(
                "source" to clientSource,
                "tenant_id" to command.accommodationId,
                "source_process_id" to command.processId,
                "process_version" to command.processVersion,
                "step_id" to command.elementId,
                "segment_type" to if (command.metricType == "PROCESSING") "STEP" else "WAIT",
                "actor" to actorId,
                "selected_kind" to if (manual) "MANUAL" else "RECENT",
            )
        if (manual) body["manual_ms"] = command.manualSeconds!! * 1000L
        val status =
            try {
                val request =
                    HttpRequest
                        .newBuilder(URI.create("$base/api/analytics/process-segment-standards"))
                        .timeout(Duration.ofSeconds(5))
                        .header("Authorization", "Bearer $accessToken")
                        .header("Content-Type", "application/json")
                        .PUT(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                        .build()
                http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                throw unavailable()
            } catch (_: Exception) {
                // Do not log headers, bodies or provider credentials.
                log.log(System.Logger.Level.WARNING, "DiFlow standards unavailable")
                throw unavailable()
            }
        when (status) {
            200 -> {
                Unit
            }

            404 -> {
                throw AnalyticFailure("ANALYTIC_STANDARD_NOT_READY", AnalyticFailureKind.NOT_FOUND, "This step has no completed case yet")
            }

            422 -> {
                throw AnalyticFailure("ANALYTIC_INVALID_INPUT", AnalyticFailureKind.INVALID_INPUT, "Standard was rejected")
            }

            else -> {
                log.log(System.Logger.Level.WARNING, "DiFlow standards answered $status")
                throw unavailable()
            }
        }
    }

    private fun unavailable() = AnalyticFailure("ANALYTIC_UNAVAILABLE", AnalyticFailureKind.UNAVAILABLE, "Standards are unavailable")
}
