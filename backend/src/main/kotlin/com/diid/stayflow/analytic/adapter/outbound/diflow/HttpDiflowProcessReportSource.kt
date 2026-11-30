package com.diid.stayflow.analytic.adapter.outbound.diflow

import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.result.ProcessCaseDailyRow
import com.diid.stayflow.analytic.application.result.ProcessDailyReportRow
import com.diid.stayflow.analytic.application.result.ProcessReportRow
import com.diid.stayflow.analytic.application.result.ProcessReportSnapshot
import com.diid.stayflow.analytic.application.result.ProcessReportStandard
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** DiFlow owns completed-case statistics and time standards. This adapter only reads them for one hotel. */
class HttpDiflowProcessReportSource(
    baseUrl: String,
    private val accessToken: String,
    private val json: ObjectMapper,
    private val timeZones: AnalyticAccommodationTimeZone,
    private val clientSource: String,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build(),
) : ProcessReportSource {
    private val base = baseUrl.trimEnd('/')
    private val log = System.getLogger(HttpDiflowProcessReportSource::class.java.name)

    init {
        require(URI.create(base).let { it.scheme in setOf("http", "https") && it.host != null })
        require(accessToken.isNotBlank() && clientSource.isNotBlank())
    }

    override fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ) = snapshot(accommodationId, processId, processVersion, from, until)?.rows.orEmpty()

    /**
     * Null only when the hotel has no time zone to scope the statistics by. A DiFlow that cannot be reached or answers
     * with something unusable is a failure, never a report that looks empty.
     */
    override fun snapshot(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): ProcessReportSnapshot? {
        val parameters = scope(accommodationId, processId, processVersion, from, until) ?: return null
        val daily = get("process-segment-daily-stats", parameters, processVersion) ?: throw unavailable()
        val standards = get("process-segment-standards", parameters, processVersion)
        return try {
            val rows = dailyRows(daily)
            ProcessReportSnapshot(
                summary(rows),
                rows,
                caseDaily(daily),
                standards = standards?.let(::standards).orEmpty(),
            )
        } catch (_: Exception) {
            log.log(System.Logger.Level.WARNING, "DiFlow segment statistics malformed")
            throw unavailable()
        }
    }

    override fun standards(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): List<ProcessReportStandard>? {
        val parameters = scope(accommodationId, processId, processVersion, from, until) ?: return null
        val body = get("process-segment-standards", parameters, processVersion) ?: return null
        return try {
            standards(body)
        } catch (_: Exception) {
            log.log(System.Logger.Level.WARNING, "DiFlow segment standards malformed")
            null
        }
    }

    /** Daily rows cannot describe part of a hotel day: include the current local day and the preceding N-1 days. */
    private fun scope(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        from: Instant,
        until: Instant,
    ): Map<String, String>? {
        val zone = timeZones.timeZone(accommodationId)?.let(ZoneId::of) ?: return null
        return mapOf(
            "source" to clientSource,
            "tenant_id" to accommodationId,
            "source_process_id" to processId,
            "process_version" to processVersion.toString(),
            "from" to from.atZone(zone).toLocalDate().toString(),
            "to" to until.atZone(zone).toLocalDate().toString(),
        )
    }

    private fun unavailable() =
        AnalyticFailure(
            "ANALYTIC_UNAVAILABLE",
            AnalyticFailureKind.UNAVAILABLE,
            "Process statistics are unavailable",
        )

    /** The scope echoed by DiFlow must be the one asked for; anything else is treated as unavailable. */
    private fun get(
        path: String,
        parameters: Map<String, String>,
        processVersion: Int,
    ): JsonNode? {
        val query = parameters.entries.joinToString("&") { (key, value) -> "$key=${encode(value)}" }
        return try {
            val request =
                HttpRequest
                    .newBuilder(URI.create("$base/api/analytics/$path?$query"))
                    .timeout(Duration.ofSeconds(5))
                    .header("Authorization", "Bearer $accessToken")
                    .GET()
                    .build()
            val response = http.send(request, HttpResponse.BodyHandlers.ofString())
            if (response.statusCode() != 200) {
                log.log(System.Logger.Level.WARNING, "DiFlow $path answered ${response.statusCode()}")
                null
            } else {
                val body = json.readTree(response.body())
                for (key in listOf("source", "tenant_id", "source_process_id", "from", "to")) {
                    require(text(body, key) == parameters.getValue(key)) { "Statistics scope mismatch" }
                }
                require(nonnegativeLong(body, "process_version") == processVersion.toLong())
                body
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            null
        } catch (_: Exception) {
            // Do not log headers, response bodies or provider credentials.
            log.log(System.Logger.Level.WARNING, "DiFlow $path unavailable")
            null
        }
    }

    /** STEP is processing and WAIT is waiting; the whole-case segment is read by `caseDaily`. */
    private fun metric(type: String): String? =
        when (type) {
            "STEP" -> "PROCESSING"
            "WAIT" -> "WAITING"
            "CASE" -> null
            else -> throw IllegalArgumentException("Unknown segment type")
        }

    private fun dailyRows(body: JsonNode): List<ProcessDailyReportRow> {
        require(body.path("rows").isArray)
        val first = LocalDate.parse(text(body, "from"))
        val last = LocalDate.parse(text(body, "to"))
        return body.path("rows").mapNotNull { row ->
            val metric = metric(text(row, "segment_type")) ?: return@mapNotNull null
            val count = nonnegativeLong(row, "sample_count")
            require(count > 0)
            val date = LocalDate.parse(text(row, "stat_date"))
            require(!date.isBefore(first) && !date.isAfter(last))
            ProcessDailyReportRow(
                date.toString(),
                text(row, "step_id"),
                metric,
                count,
                nonnegativeLong(row, "total_duration_ms"),
                emptyList(),
                row.path("band_counts").map {
                    require(it.isIntegralNumber && it.intValue() >= 0)
                    it.intValue()
                },
            )
        }
    }

    /** The whole-case segment is the completed-case count and start-to-end time of each hotel day. */
    private fun caseDaily(body: JsonNode): List<ProcessCaseDailyRow> =
        body.path("rows").filter { text(it, "segment_type") == "CASE" }.map { row ->
            val count = nonnegativeLong(row, "sample_count")
            require(count > 0)
            ProcessCaseDailyRow(LocalDate.parse(text(row, "stat_date")).toString(), count, nonnegativeLong(row, "total_duration_ms"))
        }

    private fun summary(daily: List<ProcessDailyReportRow>) =
        daily.groupBy { it.elementId to it.metricType }.map { (key, values) ->
            val count = values.fold(0L) { sum, row -> Math.addExact(sum, row.sampleCount) }
            val total = values.fold(0L) { sum, row -> Math.addExact(sum, row.totalDurationMs) }
            ProcessReportRow(key.first, count, null, null, total.toDouble() / count / 1000, count, emptyList(), key.second)
        }

    private fun standards(body: JsonNode): List<ProcessReportStandard> {
        require(body.path("segments").isArray)
        return body.path("segments").mapNotNull { row ->
            val metric = metric(text(row, "segment_type")) ?: return@mapNotNull null
            ProcessReportStandard(
                text(row, "step_id"),
                metric,
                row.path("selected_kind").let { if (it.isNull || it.isMissingNode) null else it.textValue() },
                positiveSeconds(row, "reference_ms"),
                positiveSeconds(row, "manual_ms"),
                positiveSeconds(row, "best_ms"),
                positiveSeconds(row, "recent_ms"),
                row.path("warning_bands").map {
                    require(it.isIntegralNumber && it.intValue() > 0)
                    it.intValue()
                },
            )
        }
    }

    private fun positiveSeconds(
        node: JsonNode,
        field: String,
    ): Double? =
        node.path(field).let {
            require(it.isNull || it.isMissingNode || (it.isIntegralNumber && it.longValue() > 0))
            if (it.isIntegralNumber) it.longValue().toDouble() / 1000 else null
        }

    private fun encode(value: String) = URLEncoder.encode(value, Charsets.UTF_8).replace("+", "%20")

    private fun text(
        node: JsonNode,
        field: String,
    ): String =
        node.path(field).let {
            require(it.isTextual && it.textValue().isNotBlank())
            it.textValue()
        }

    private fun nonnegativeLong(
        node: JsonNode,
        field: String,
    ): Long =
        node.path(field).let {
            require(it.isIntegralNumber && it.canConvertToLong() && it.longValue() >= 0)
            it.longValue()
        }
}
