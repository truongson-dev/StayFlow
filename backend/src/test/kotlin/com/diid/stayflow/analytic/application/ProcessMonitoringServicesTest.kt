package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.port.outbound.AnalyticAccommodationTimeZone
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessReportSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffFact
import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcomeReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessWorkCandidate
import com.diid.stayflow.analytic.application.port.outbound.ProcessWorkforceSource
import com.diid.stayflow.analytic.application.port.outbound.StaffCompletionWindow
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.CompletedProcessWork
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ReadProcessReportService
import com.diid.stayflow.analytic.application.service.ReadProcessWorkforceService
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ProcessMonitoringServicesTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private var activeVersion: Int? = 3
    private val processes =
        object : BpmnProcessRepository {
            override fun activeProcesses(): List<BpmnProcessSummary> = emptyList()

            override fun activeVersion(processId: String): Int? = this@ProcessMonitoringServicesTest.activeVersion

            override fun definition(
                processId: String,
                version: Int,
            ): BpmnProcessDefinition = error("unused")
        }
    private val actor = AnalyticActor("STAFF", "manager", "hotel")
    private var denied = false
    private val authorization =
        AnalyticAuthorization { _, _, _ ->
            if (denied) {
                throw com.diid.stayflow.analytic.domain.exception.AnalyticFailure(
                    "ANALYTIC_ACCESS_DENIED",
                    com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind.FORBIDDEN,
                    "Operation is not permitted",
                )
            }
        }

    @Test fun `report authorizes before querying source and rejects invalid windows`() {
        val calls = mutableListOf<List<Any?>>()
        val source =
            ProcessReportSource { hotel, process, version, from, until ->
                calls += listOf(hotel, process, version, from, until)
                emptyList()
            }
        val service =
            ReadProcessReportService(
                AnalyticIdentity { actor },
                authorization,
                processes,
                source,
                AnalyticBoundary(),
                clock,
            )

        denied = true
        val forbidden = assertThrows(AnalyticOperationException::class.java) { service.read("hotel", "process", 7, null, null) }
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, forbidden.kind)
        assertTrue(calls.isEmpty())
        denied = false

        val invalid = assertThrows(AnalyticOperationException::class.java) { service.read("hotel", "process", 14, null, null) }
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, invalid.kind)
        assertTrue(calls.isEmpty())

        val result = service.read("hotel", "process", 7, null, null)
        assertEquals(3, result.processVersion)
        assertEquals(now.minusSeconds(7 * 86400L), result.from)
        assertEquals(now, result.until)
        assertEquals(null, result.slaAvailable)
        assertEquals(listOf("hotel", "process", 3, result.from, now), calls.single())

        activeVersion = null
        val missing = assertThrows(AnalyticOperationException::class.java) { service.read("hotel", "process", 7, null, null) }
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, missing.kind)
        assertEquals(1, calls.size)
    }

    @Test fun `workforce authorizes before directory and source and validates pagination`() {
        var directoryCalls = 0
        var sourceCalls = 0
        val directory =
            ProcessStaffDirectory { _, _ ->
                directoryCalls++
                emptyList()
            }
        val source =
            ProcessWorkforceSource { _, _, _, _, _ ->
                sourceCalls++
                emptyList()
            }
        val service = workforce(directory, source, ProcessTaskOutcomeReader { _, _ -> emptyMap() })

        denied = true
        val forbidden =
            assertThrows(AnalyticOperationException::class.java) {
                service.read("hotel", "process", 0, 20, null)
            }
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, forbidden.kind)
        assertEquals(0, directoryCalls)
        assertEquals(0, sourceCalls)
        denied = false

        val badPage =
            assertThrows(AnalyticOperationException::class.java) {
                service.read("hotel", "process", -1, 20, null)
            }
        val badSize =
            assertThrows(AnalyticOperationException::class.java) {
                service.read("hotel", "process", 0, 51, null)
            }
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, badPage.kind)
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, badSize.kind)
        assertEquals(0, directoryCalls)
        assertEquals(0, sourceCalls)
    }

    @Test fun `today report uses hotel calendar and preserves unavailable source`() {
        val source =
            object : ProcessReportSource {
                override fun read(
                    accommodationId: String,
                    processId: String,
                    processVersion: Int,
                    from: Instant,
                    until: Instant,
                ) = error("Unavailable snapshot must not read another aggregation source")

                override fun snapshot(
                    accommodationId: String,
                    processId: String,
                    processVersion: Int,
                    from: Instant,
                    until: Instant,
                ) = null
            }
        val result =
            ReadProcessReportService(
                AnalyticIdentity { actor },
                authorization,
                processes,
                source,
                AnalyticBoundary(),
                clock,
                AnalyticAccommodationTimeZone { "Asia/Ho_Chi_Minh" },
            ).read("hotel", "process", 1, null, null)
        assertEquals(Instant.parse("2026-10-25T17:00:00Z"), result.from)
        assertFalse(result.available)
        assertTrue(result.rows.isEmpty())
        assertTrue(result.dailyRows.isEmpty())
        assertTrue(result.active.isEmpty())
    }

    @Test fun `report separates a source that cannot be reached from a source with no data`() {
        fun service(source: ProcessReportSource) =
            ReadProcessReportService(
                AnalyticIdentity { actor },
                authorization,
                processes,
                source,
                AnalyticBoundary(),
                clock,
                AnalyticAccommodationTimeZone { "Asia/Ho_Chi_Minh" },
            )
        val unreachable =
            ProcessReportSource { _, _, _, _, _ ->
                throw AnalyticFailure("ANALYTIC_UNAVAILABLE", AnalyticFailureKind.UNAVAILABLE, "Process statistics are unavailable")
            }
        val failure = assertThrows(AnalyticOperationException::class.java) { service(unreachable).read("hotel", "process", 1, null, null) }
        assertEquals(AnalyticOperationFailureKind.UNAVAILABLE, failure.kind)
        assertEquals("ANALYTIC_UNAVAILABLE", failure.code)

        val answeredEmpty = service(ProcessReportSource { _, _, _, _, _ -> emptyList() }).read("hotel", "process", 1, null, null)
        assertTrue(answeredEmpty.available)
        assertTrue(answeredEmpty.rows.isEmpty())
    }

    @Test fun `workforce pages real on shift and off shift windows and exposes a next page`() {
        val active = ProcessStaffFact("a", "An", true, now.minusSeconds(7200), now.plusSeconds(7200), listOf("manager"))
        val nextActive = ProcessStaffFact("c", "Chau", true, now.minusSeconds(3600), now.plusSeconds(3600), listOf("receptionist"))
        val offDuty = ProcessStaffFact("b", "Binh", false, null, null, listOf("housekeeper"))
        val directory =
            ProcessStaffDirectory { hotel, at ->
                assertEquals("hotel", hotel)
                assertEquals(now, at)
                listOf(offDuty, nextActive, active)
            }
        val windowsRead = mutableListOf<List<StaffCompletionWindow>>()
        val source =
            ProcessWorkforceSource { _, _, version, windows, until ->
                assertEquals(3, version)
                assertEquals(now, until)
                windowsRead += windows
                emptyList()
            }
        val service = workforce(directory, source, ProcessTaskOutcomeReader { _, _ -> emptyMap() })

        val activePage = service.read("hotel", "process", 0, 1, true)
        assertEquals(listOf("a"), activePage.items.map { it.id })
        assertTrue(activePage.hasNext)
        assertEquals(now.minusSeconds(7200), activePage.items.single().completedSince)
        assertEquals(listOf(StaffCompletionWindow("a", now.minusSeconds(7200))), windowsRead.last())

        val offDutyPage = service.read("hotel", "process", 0, 1, false)
        assertEquals(listOf("b"), offDutyPage.items.map { it.id })
        assertFalse(offDutyPage.items.single().onDuty)
        assertEquals(now.minusSeconds(86400), offDutyPage.items.single().completedSince)
        assertEquals(listOf(StaffCompletionWindow("b", now.minusSeconds(86400))), windowsRead.last())
    }

    @Test fun `workforce counts only task-owned completions by the final owner inside the staff window`() {
        val staff = ProcessStaffFact("a", "An", true, now.minusSeconds(3600), now.plusSeconds(3600), emptyList())
        val source =
            ProcessWorkforceSource { _, _, _, _, _ ->
                listOf("claimed", "reassigned", "late", "done").map { taskId ->
                    ProcessWorkCandidate(
                        "a",
                        CompletedProcessWork(taskId, "case-$taskId", "Task_Work", now.minusSeconds(10)),
                        now.minusSeconds(10),
                    )
                }
            }
        val sourceCalls = mutableListOf<Set<String>>()
        val outcomes =
            ProcessTaskOutcomeReader { hotelId, taskIds ->
                assertEquals("hotel", hotelId)
                sourceCalls += taskIds
                mapOf(
                    "claimed" to ProcessTaskOutcome(null, null), // a COMPLETE wait step does not prove task completion
                    "reassigned" to ProcessTaskOutcome(now.minusSeconds(30), "b"),
                    "late" to ProcessTaskOutcome(now.plusSeconds(1), "a"),
                    "done" to ProcessTaskOutcome(now.minusSeconds(20), "a"),
                )
            }
        val result =
            workforce(
                ProcessStaffDirectory { _, _ -> listOf(staff) },
                source,
                outcomes,
            ).read("hotel", "process", 0, 20, true)

        assertEquals(1L, result.items.single().completedCount)
        assertEquals(
            listOf("done"),
            result.items
                .single()
                .completed
                .map { it.taskId },
        )
        assertEquals(setOf("claimed", "reassigned", "late", "done"), sourceCalls.single())
    }

    private fun workforce(
        directory: ProcessStaffDirectory,
        source: ProcessWorkforceSource,
        taskOutcomes: ProcessTaskOutcomeReader,
    ): ReadProcessWorkforceService =
        ReadProcessWorkforceService(
            AnalyticIdentity { actor },
            authorization,
            processes,
            directory,
            source,
            taskOutcomes,
            AnalyticBoundary(),
            clock,
        )
}
