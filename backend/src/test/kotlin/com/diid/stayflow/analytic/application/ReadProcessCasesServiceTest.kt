package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseKey
import com.diid.stayflow.analytic.application.port.outbound.ProcessCasePage
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseRow
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSearch
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseVisit
import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffFact
import com.diid.stayflow.analytic.application.query.ReadProcessCasesQuery
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ReadProcessCasesService
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.model.ProcessCaseStatus
import com.diid.stayflow.analytic.domain.model.ProcessMapBounds
import com.diid.stayflow.analytic.domain.model.ProcessMapLayout
import com.diid.stayflow.analytic.domain.model.ProcessMapNode
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ReadProcessCasesServiceTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private var allowed = true
    private var zone: String? = null
    private val rows = mutableListOf<ProcessCaseRow>()
    private val visits = mutableMapOf<ProcessCaseKey, List<ProcessCaseVisit>>()
    private var scope: ProcessCaseScope? = null
    private var asked: Triple<ProcessCaseStatus?, ProcessCaseSearch?, Pair<Int, Int>>? = null
    private var total = 0L

    private fun node(
        id: String,
        type: String,
        name: String? = null,
    ) = ProcessMapNode(id, type, name, null, ProcessMapBounds(0.0, 0.0, 1.0, 1.0), null)

    private val drawings =
        mapOf(
            "Process_Checkout" to
                listOf(
                    node("Lane_Desk", "lane", "Lễ tân"),
                    node("Task_CollectPayment", "userTask", "Thu tiền"),
                    node("End_Checkout", "endEvent", "Hoàn tất checkout"),
                ),
            "Process_Draft" to listOf(node("Task_Draft", "userTask", "Bản nháp")),
        )
    private val active =
        listOf(
            BpmnProcessSummary("Process_Checkout", 2, "Trả phòng", null),
            BpmnProcessSummary("Process_Draft", 1, "Quy trình nháp", null),
        )

    private fun service() =
        ReadProcessCasesService(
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
            ProcessMapLayoutReader { xml -> ProcessMapLayout(drawings.getValue(xml), emptyList()) },
            ProcessStaffDirectory { _, _ ->
                listOf(
                    ProcessStaffFact("s1", "Nguyễn Mai", true, null, null, listOf("HOUSEKEEPER")),
                    ProcessStaffFact("s2", "Lê Hùng", false, null, null, listOf("RECEPTIONIST")),
                )
            },
            object : ProcessCaseSource {
                override fun page(
                    scope: ProcessCaseScope,
                    status: ProcessCaseStatus?,
                    search: ProcessCaseSearch?,
                    page: Int,
                    size: Int,
                ): ProcessCasePage {
                    this@ReadProcessCasesServiceTest.scope = scope
                    asked = Triple(status, search, page to size)
                    return ProcessCasePage(total, rows)
                }

                override fun visits(
                    accommodationId: String,
                    cases: Collection<ProcessCaseKey>,
                ) = visits.filterKeys { it in cases }
            },
            AnalyticBoundary(),
            clock,
            { zone },
        )

    private fun query(
        processId: String? = null,
        days: Int = 7,
        status: String = "ALL",
        search: String? = null,
        page: Int = 0,
        size: Int = 20,
    ) = ReadProcessCasesQuery("hotel", processId, days, status, search, page, size)

    private fun row(
        caseId: String,
        status: ProcessCaseStatus,
        startedMinutesAgo: Long,
        endedMinutesAgo: Long?,
        last: String = "Task_CollectPayment",
        assignee: String? = null,
        process: String = "Process_Checkout",
    ) = ProcessCaseRow(
        process,
        caseId,
        status,
        now.minusSeconds(startedMinutesAgo * 60),
        endedMinutesAgo?.let { now.minusSeconds(it * 60) },
        last,
        assignee,
        null,
        null,
    )

    @Test fun `a running case reports where it stands and how long it has run while an ended one has its fixed duration`() {
        rows += row("run", ProcessCaseStatus.RUNNING, 90, null, assignee = "s1")
        rows += row("done", ProcessCaseStatus.COMPLETED, 60, 30, last = "End_Checkout")
        total = 2

        val result = service().read(query(processId = "Process_Checkout"))
        val (running, done) = result.items

        assertEquals(2, result.total)
        assertEquals(5400L, running.durationSeconds)
        assertEquals("Task_CollectPayment", running.currentStep?.elementId)
        assertEquals("Thu tiền", running.currentStep?.label)
        assertEquals("Nguyễn Mai", running.assigneeName)
        assertEquals("Trả phòng", running.processName)
        assertEquals(1800L, done.durationSeconds)
        assertNull(done.currentStep)
    }

    @Test fun `completion is read from the definition's end events and a process drawing none is unknown`() {
        service().read(query())

        assertEquals(setOf("Process_Checkout/End_Checkout"), scope!!.endElements)
        assertEquals(setOf("Process_Draft"), scope!!.endless)
        assertEquals(setOf("Process_Checkout", "Process_Draft"), scope!!.processIds)
    }

    @Test fun `a case with no known end has no duration`() {
        rows += row("what", ProcessCaseStatus.UNKNOWN, 30, null, last = "Task_Draft", process = "Process_Draft")

        val item = service().read(query()).items.single()

        assertNull(item.durationSeconds)
        assertEquals("Bản nháp", item.currentStep?.label)
    }

    @Test fun `a step nobody was assigned to names the staff who acted and never a guest`() {
        rows += row("desk", ProcessCaseStatus.COMPLETED, 60, 10).copy(actorId = "s2")
        rows += row("guest", ProcessCaseStatus.COMPLETED, 60, 20).copy(actorId = "stay-1")
        rows += row("given", ProcessCaseStatus.COMPLETED, 60, 30, assignee = "s1").copy(actorId = null)
        visits[ProcessCaseKey("Process_Checkout", "desk")] =
            listOf(
                ProcessCaseVisit("Task_CollectPayment", now.minusSeconds(120), now, null, "s2"),
                ProcessCaseVisit("Gateway_1", now.minusSeconds(60), now, null, "stay-1"),
                ProcessCaseVisit("Gateway_2", now.minusSeconds(30), now, "s1", null),
            )

        val items = service().read(query()).items.associateBy { it.caseId }

        assertEquals("Lê Hùng", items.getValue("desk").assigneeName)
        assertEquals(null, items.getValue("guest").assigneeName)
        assertEquals(null, items.getValue("guest").assigneeId)
        assertEquals("Nguyễn Mai", items.getValue("given").assigneeName)
        assertEquals(listOf("Lê Hùng", null, "Nguyễn Mai"), items.getValue("desk").steps.map { it.assigneeName })
    }

    @Test fun `the trail keeps the latest visits and counts them all`() {
        rows += row("busy", ProcessCaseStatus.RUNNING, 120, null)
        visits[ProcessCaseKey("Process_Checkout", "busy")] =
            (1..45).map {
                ProcessCaseVisit(
                    if (it ==
                        45
                    ) {
                        "Task_CollectPayment"
                    } else {
                        "Gateway_$it"
                    },
                    now.minusSeconds(60L * (50 - it)),
                    null,
                    if (it == 45) "s2" else null,
                )
            }

        val item = service().read(query()).items.single()

        assertEquals(45, item.stepCount)
        assertEquals(40, item.steps.size)
        assertEquals("Gateway_6", item.steps.first().elementId)
        assertEquals("Thu tiền", item.steps.last().label)
        assertEquals("userTask", item.steps.last().elementType)
        assertEquals("Lê Hùng", item.steps.last().assigneeName)
        assertNull(item.steps.first().label)
    }

    @Test fun `search matches the case id prefix, step labels and ids, and staff names`() {
        service().read(query(search = "  Thu "))

        val search = asked!!.second!!
        assertEquals("thu", search.idPrefix)
        assertEquals(setOf("Task_CollectPayment"), search.elementIds)
        assertEquals(emptySet<String>(), search.staffIds)

        service().read(query(search = "mai"))
        assertEquals(setOf("s1"), asked!!.second!!.staffIds)

        service().read(query(search = " "))
        assertNull(asked!!.second)
    }

    @Test fun `days count from the hotel's local midnight and open cases are looked for further back`() {
        zone = "Asia/Ho_Chi_Minh"
        service().read(query(days = 1))

        assertEquals(Instant.parse("2026-10-25T17:00:00Z"), scope!!.endedFrom)
        assertEquals(now.minusSeconds(30L * 24 * 3600), scope!!.activeFrom)
        assertEquals(now, scope!!.until)

        zone = null
        service().read(query(days = 30))
        assertEquals(Instant.parse("2026-09-27T00:00:00Z"), scope!!.endedFrom)
        assertEquals(now.minusSeconds(30L * 24 * 3600), scope!!.activeFrom)
    }

    @Test fun `status filter and page go to the source as asked`() {
        service().read(query(status = "COMPLETED", page = 2, size = 10))

        assertEquals(ProcessCaseStatus.COMPLETED, asked!!.first)
        assertEquals(2 to 10, asked!!.third)

        service().read(query(status = "ALL"))
        assertNull(asked!!.first)
    }

    private fun failure(query: ReadProcessCasesQuery) = assertThrows(AnalyticOperationException::class.java) { service().read(query) }.kind

    @Test fun `authorizes first and rejects what the list cannot answer`() {
        allowed = false
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure(query()))
        allowed = true
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(days = 14)))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(size = 51)))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(page = -1)))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(status = "DONE")))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure(query(search = "x".repeat(81))))
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure(query(processId = "Process_Gone")))
    }
}
