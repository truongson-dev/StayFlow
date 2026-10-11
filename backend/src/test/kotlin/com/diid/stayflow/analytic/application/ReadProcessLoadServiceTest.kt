package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadCase
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadVisit
import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.query.ReadProcessLoadQuery
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.ProcessLoadHourResult
import com.diid.stayflow.analytic.application.result.ProcessReportRow
import com.diid.stayflow.analytic.application.result.ProcessReportStandard
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ReadProcessLoadService
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.model.ProcessMapBounds
import com.diid.stayflow.analytic.domain.model.ProcessMapLayout
import com.diid.stayflow.analytic.domain.model.ProcessMapNode
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ReadProcessLoadServiceTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private var allowed = true
    private var zone: String? = null
    private var standards: List<ProcessReportStandard>? =
        listOf(
            standard("Task_Clean", 600.0),
            standard("Task_Inspect", 300.0, bands = listOf(20, 40, 60)),
            standard("Task_Wait", 60.0, metric = "WAITING"),
            standard("Task_Unknown", null),
        )
    private val cases = mutableListOf<ProcessLoadCase>()
    private var scope: ProcessLoadScope? = null
    private var standardsAsked: List<Any>? = null

    private fun standard(
        element: String,
        reference: Double?,
        metric: String = "PROCESSING",
        bands: List<Int> = listOf(20, 40, 60, 80),
    ) = ProcessReportStandard(element, metric, "RECENT", reference, null, null, null, bands)

    private fun node(
        id: String,
        type: String,
    ) = ProcessMapNode(id, type, id, null, ProcessMapBounds(0.0, 0.0, 1.0, 1.0), null)

    private val active = listOf(BpmnProcessSummary("Process_Housekeeping", 4, "Buồng phòng", null))

    private fun service() =
        ReadProcessLoadService(
            AnalyticIdentity { AnalyticActor("OWNER", "owner", "hotel") },
            AnalyticAuthorization { _, _, _ ->
                if (!allowed) throw AnalyticFailure("ANALYTIC_ACCESS_DENIED", AnalyticFailureKind.FORBIDDEN, "Operation is not permitted")
            },
            object : BpmnProcessRepository {
                override fun activeProcesses() = active

                override fun activeVersion(processId: String) = active.firstOrNull { it.id == processId }?.version

                override fun definition(
                    processId: String,
                    version: Int,
                ) = BpmnProcessDefinition(processId, version, processId, null, processId)
            },
            ProcessMapLayoutReader {
                ProcessMapLayout(listOf(node("Lane", "lane"), node("Task_Clean", "userTask"), node("End_Done", "endEvent")), emptyList())
            },
            object : ProcessReportSource {
                override fun read(
                    accommodationId: String,
                    processId: String,
                    processVersion: Int,
                    from: Instant,
                    until: Instant,
                ) = emptyList<ProcessReportRow>()

                override fun standards(
                    accommodationId: String,
                    processId: String,
                    processVersion: Int,
                    from: Instant,
                    until: Instant,
                ) = standards.also { standardsAsked = listOf(accommodationId, processId, processVersion, from, until) }
            },
            ProcessLoadSource { asked ->
                scope = asked
                cases
            },
            AnalyticBoundary(),
            Clock.fixed(now, ZoneOffset.UTC),
            { zone },
        )

    private fun query(
        days: Int = 1,
        processId: String = "Process_Housekeeping",
    ) = ReadProcessLoadQuery("hotel", processId, days)

    private fun case(
        id: String,
        start: String,
        vararg visits: Pair<String, Double>,
    ) = ProcessLoadCase(id, Instant.parse(start), visits.map { ProcessLoadVisit(it.first, it.second) })

    private fun hour(
        hour: Int,
        good: Int = 0,
        watch: Int = 0,
        warn: Int = 0,
        bad: Int = 0,
        none: Int = 0,
    ) = ProcessLoadHourResult(hour, good, watch, warn, bad, none)

    @Test fun `a case reads as its worst step against that step's own standard`() {
        cases += case("a", "2026-10-26T08:10:00Z", "Task_Clean" to 500.0, "Task_Inspect" to 500.0)
        cases += case("b", "2026-10-26T08:50:00Z", "Task_Clean" to 500.0)
        cases += case("c", "2026-10-26T08:55:00Z", "Task_Clean" to 720.0)
        cases += case("d", "2026-10-26T08:56:00Z", "Task_Clean" to 840.0)
        cases += case("e", "2026-10-26T08:57:00Z", "Task_Clean" to 960.0, "Task_Inspect" to 10.0)

        val result = service().read(query())

        assertEquals(5, result.totalCases)
        assertEquals(listOf(hour(8, good = 1, watch = 1, warn = 1, bad = 2)), result.hours)
    }

    @Test fun `a case with no step that has a standard has no tone and a standard is never inferred from other steps`() {
        cases += case("nothing", "2026-10-26T01:00:00Z")
        cases += case("other", "2026-10-26T01:30:00Z", "Task_Other" to 99999.0)
        cases += case("zero", "2026-10-26T01:40:00Z", "Task_Unknown" to 99999.0)
        cases += case("waiting", "2026-10-26T01:50:00Z", "Task_Wait" to 99999.0)
        cases += case("mixed", "2026-10-26T01:55:00Z", "Task_Other" to 99999.0, "Task_Clean" to 1.0)

        assertEquals(listOf(hour(1, good = 1, none = 4)), service().read(query()).hours)
    }

    @Test fun `only processing standards with a positive reference are measured`() {
        cases += case("a", "2026-10-26T01:00:00Z")

        service().read(query())

        assertEquals(setOf("Task_Clean", "Task_Inspect"), scope!!.standardElements)
        assertEquals(setOf("Process_Housekeeping/End_Done"), scope!!.endElements)
        assertEquals("Process_Housekeeping", scope!!.processId)
        assertEquals("hotel", scope!!.accommodationId)
        assertEquals(listOf("hotel", "Process_Housekeeping", 4), standardsAsked!!.take(3))
    }

    @Test fun `without standards every case has no tone`() {
        standards = null
        cases += case("a", "2026-10-26T03:00:00Z", "Task_Clean" to 99999.0)

        assertEquals(listOf(hour(3, none = 1)), service().read(query()).hours)
        assertEquals(emptySet<String>(), scope!!.standardElements)
    }

    @Test fun `the hour is the hotel-local hour of the start, counts are summed over days and only busy hours are listed in order`() {
        zone = "Asia/Ho_Chi_Minh"
        cases += case("late", "2026-10-26T17:30:00Z")
        cases += case("night", "2026-10-24T17:05:00Z", "Task_Clean" to 5.0)
        cases += case("noon", "2026-10-25T05:00:00Z", "Task_Clean" to 5000.0)
        cases += case("noon2", "2026-10-24T05:59:59Z", "Task_Clean" to 5.0)
        cases += case("dawn", "2026-10-25T23:00:00Z")

        val result = service().read(query(days = 7))

        assertEquals(5, result.totalCases)
        assertEquals(7, result.days)
        assertEquals("Process_Housekeeping", result.processId)
        assertEquals(
            listOf(hour(0, good = 1, none = 1), hour(6, none = 1), hour(12, good = 1, bad = 1)),
            result.hours,
        )
    }

    @Test fun `days count from the hotel's local midnight and fall back to UTC`() {
        zone = "Asia/Ho_Chi_Minh"
        service().read(query(days = 1))
        assertEquals(Instant.parse("2026-10-25T17:00:00Z"), scope!!.from)
        assertEquals(now, scope!!.until)
        assertEquals(ReadProcessLoadService.MAX_CASES, scope!!.limit)
        assertEquals(scope!!.from, standardsAsked!![3])

        service().read(query(days = 30))
        assertEquals(Instant.parse("2026-10-24T17:00:00Z").minusSeconds(28L * 24 * 3600), scope!!.from)

        zone = null
        service().read(query(days = 7))
        assertEquals(Instant.parse("2026-10-20T00:00:00Z"), scope!!.from)
    }

    @Test fun `no cases is an empty histogram`() {
        val result = service().read(query())

        assertEquals(0, result.totalCases)
        assertEquals(emptyList<ProcessLoadHourResult>(), result.hours)
        assertNotNull(scope)
    }

    private fun failure(query: ReadProcessLoadQuery) = assertThrows(AnalyticOperationException::class.java) { service().read(query) }.kind

    @Test fun `authorizes first and rejects what the histogram cannot answer`() {
        allowed = false
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure(query()))
        allowed = true
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(days = 14)))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(days = 0)))
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure(query(processId = "Process_Gone")))
    }
}
