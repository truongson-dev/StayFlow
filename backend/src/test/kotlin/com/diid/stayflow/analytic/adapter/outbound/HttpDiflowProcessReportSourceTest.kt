package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowProcessReportSource
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.time.Instant

class HttpDiflowProcessReportSourceTest {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val json = jacksonObjectMapper()
    private var dailyStatus = 200
    private var standardsStatus = 200
    private val scope = """"source":"stayflow","tenant_id":"hotel a","source_process_id":"Process_A","process_version":3,
        "from":"2026-10-27","to":"2026-10-27""""
    private var daily = """{$scope,"rows":[
          {"stat_date":"2026-10-27","step_id":"Task_A","segment_type":"STEP","sample_count":2,"total_duration_ms":60000,"mean_duration_ms":30000.0,"band_counts":[1,0,1,0,0]},
          {"stat_date":"2026-10-27","step_id":"Task_A","segment_type":"WAIT","sample_count":1,"total_duration_ms":10000,"mean_duration_ms":10000.0},
          {"stat_date":"2026-10-27","step_id":"${'$'}case","segment_type":"CASE","sample_count":1,"total_duration_ms":90000,"mean_duration_ms":90000.0}
        ]}"""
    private var standards = """{$scope,"window_days":7,"reference_day":"2026-10-27","segments":[
          {"step_id":"Task_A","segment_type":"STEP","label":"A","ordinal":2,"selected_kind":"RECENT","reference_ms":30000,
           "manual_ms":null,"best_ms":25000,"recent_ms":30000,"warning_bands":[20,40,60,80]},
          {"step_id":"Task_A","segment_type":"WAIT","label":"Chờ A","ordinal":1,"selected_kind":"RECENT","reference_ms":null,
           "manual_ms":null,"best_ms":null,"recent_ms":null,"warning_bands":[20,40,60,80]},
          {"step_id":"${'$'}case","segment_type":"CASE","label":"Cả ca","ordinal":0,"selected_kind":"RECENT","reference_ms":90000,
           "manual_ms":null,"best_ms":null,"recent_ms":90000,"warning_bands":[20,40,60,80]}
        ]}"""
    private var query: String? = null

    init {
        server.createContext("/api/analytics/process-segment-daily-stats") { exchange ->
            query = exchange.requestURI.rawQuery
            reply(exchange, dailyStatus, daily)
        }
        server.createContext("/api/analytics/process-segment-standards") { exchange -> reply(exchange, standardsStatus, standards) }
        server.start()
    }

    private fun reply(
        exchange: com.sun.net.httpserver.HttpExchange,
        status: Int,
        body: String,
    ) {
        val bytes = body.toByteArray()
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    @AfterEach fun stop() = server.stop(0)

    private var zone: String? = "Asia/Ho_Chi_Minh"

    private fun read() =
        HttpDiflowProcessReportSource(
            "http://127.0.0.1:${server.address.port}",
            "test-machine-credential",
            json,
            AnalyticAccommodationTimeZone { zone },
            "stayflow",
        ).snapshot("hotel a", "Process_A", 3, Instant.parse("2026-10-26T17:00:00Z"), Instant.parse("2026-10-27T03:00:00Z"))

    @Test fun `reads scoped hotel dates and maps step and wait segments to metrics`() {
        val report = read()!!
        assertTrue(query!!.contains("tenant_id=hotel%20a"))
        assertTrue(query!!.contains("source_process_id=Process_A&process_version=3&from=2026-10-27&to=2026-10-27"))
        assertEquals(setOf("WAITING", "PROCESSING"), report.rows.map { it.metricType }.toSet())
        val processing = report.rows.single { it.metricType == "PROCESSING" }
        assertEquals(30.0, processing.meanSeconds)
        assertNull(processing.medianSeconds)
        assertNull(processing.p95Seconds)
        assertTrue(processing.durationBins.isEmpty())
        assertEquals(2, report.dailyRows.size, "the whole-case segment has no step to attach to")
        assertEquals(listOf(1, 0, 1, 0, 0), report.dailyRows.single { it.metricType == "PROCESSING" }.bandCounts)
        assertTrue(
            report.dailyRows
                .single { it.metricType == "WAITING" }
                .bandCounts
                .isEmpty(),
        )
        val completed = report.caseDaily.single()
        assertEquals(Triple("2026-10-27", 1L, 90000L), Triple(completed.statDate, completed.sampleCount, completed.totalDurationMs))
        assertTrue(report.active.isEmpty())
    }

    @Test fun `carries the standard of each step and keeps an unknown reference unknown`() {
        val standards = read()!!.standards
        assertEquals(2, standards.size)
        val processing = standards.single { it.metricType == "PROCESSING" }
        assertEquals("RECENT", processing.selectedKind)
        assertEquals(30.0, processing.referenceSeconds)
        assertEquals(25.0, processing.bestSeconds)
        assertNull(processing.manualSeconds)
        assertEquals(listOf(20, 40, 60, 80), processing.warningBands)
        assertNull(standards.single { it.metricType == "WAITING" }.referenceSeconds)
    }

    @Test fun `statistics stay available when only the standards are not`() {
        standardsStatus = 503
        val report = read()!!
        assertEquals(2, report.dailyRows.size)
        assertTrue(report.standards.isEmpty())
    }

    private fun assertUnavailable() {
        val failure = assertThrows(AnalyticFailure::class.java) { read() }
        assertEquals(AnalyticFailureKind.UNAVAILABLE, failure.kind)
        assertEquals("ANALYTIC_UNAVAILABLE", failure.code)
    }

    @Test fun `rejects a response from another tenant or process version as unavailable`() {
        daily = daily.replace("\"tenant_id\":\"hotel a\"", "\"tenant_id\":\"other hotel\"")
        assertUnavailable()
        daily = daily.replace("other hotel", "hotel a").replace("\"process_version\":3", "\"process_version\":4")
        assertUnavailable()
    }

    @Test fun `rejects malformed counts rather than substituting zero`() {
        daily = daily.replace("\"sample_count\":2", "\"sample_count\":\"2\"")
        assertUnavailable()
    }

    @Test fun `an unreachable or failing DiFlow is unavailable, not an empty report`() {
        dailyStatus = 503
        assertUnavailable()
        dailyStatus = 200
        server.stop(0)
        assertUnavailable()
    }

    @Test fun `a hotel without a time zone has no statistics to read, which is not an outage`() {
        zone = null
        assertNull(read())
    }

    @Test fun `a DiFlow that answers with no case yet is a successful empty report`() {
        daily = """{$scope,"rows":[]}"""
        val report = read()!!
        assertTrue(report.rows.isEmpty())
        assertTrue(report.dailyRows.isEmpty())
        assertTrue(report.caseDaily.isEmpty())
    }

    private fun readStandards() =
        HttpDiflowProcessReportSource(
            "http://127.0.0.1:${server.address.port}",
            "test-machine-credential",
            json,
            AnalyticAccommodationTimeZone { "Asia/Ho_Chi_Minh" },
            "stayflow",
        ).standards("hotel a", "Process_A", 3, Instant.parse("2026-10-26T17:00:00Z"), Instant.parse("2026-10-27T03:00:00Z"))

    @Test fun `reads the standards alone without the daily statistics`() {
        dailyStatus = 503

        val read = readStandards()!!

        assertEquals(30.0, read.single { it.metricType == "PROCESSING" }.referenceSeconds)
        assertEquals(listOf(20, 40, 60, 80), read.first().warningBands)
    }

    @Test fun `unavailable or foreign standards are not a successful empty list`() {
        standardsStatus = 503
        assertNull(readStandards())
        standardsStatus = 200
        standards = standards.replace("\"tenant_id\":\"hotel a\"", "\"tenant_id\":\"other hotel\"")
        assertNull(readStandards())
    }
}
