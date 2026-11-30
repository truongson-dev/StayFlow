package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.PostgresProcessEventWakeup
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseKey
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSearch
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutOpening
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.CheckoutRoom
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProgress
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep
import com.diid.stayflow.analytic.domain.model.ProcessCaseStatus
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ProcessCasePostgresTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private lateinit var jdbc: JdbcTemplate
    private lateinit var source: JdbcProcessCaseSource
    private lateinit var recorder: ProcessEventRecorder
    private val ids: () -> String = { UUID.randomUUID().toString() }

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped = url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_case_test"
        val data =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(data)
            .schemas("analytic_case_test")
            .defaultSchema("analytic_case_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(data)
        jdbc.execute("truncate diflow_outbox,accommodations,accommodation_owner cascade")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                "values('owner','case@example.test',?,'Owner',true,now(),now())",
            LoginIdentityFixture.forEmail(jdbc, "case@example.test", "x"),
        )
        listOf("hotel", "other").forEach {
            jdbc.update(
                "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                    "values(?,'owner',?,?,'hotel','active',now(),now())",
                it,
                it,
                it.take(2).uppercase(),
            )
        }
        source = JdbcProcessCaseSource(jdbc)
        recorder =
            ProcessEventRecorder(
                JdbcProcessEventRepository(jdbc, jacksonObjectMapper()),
                PostgresProcessEventWakeup(jdbc, "diflow_outbox"),
                Clock.fixed(now, ZoneOffset.UTC),
                "stayflow",
                "0.1",
            )
    }

    private fun ago(duration: Duration) = now.minus(duration)

    private fun request(
        caseId: String,
        start: Instant,
        vararg moves: Triple<GuestServiceRequestStep, String?, Duration>,
    ) = requestIn("hotel", caseId, start, *moves)

    private fun requestIn(
        hotel: String,
        caseId: String,
        start: Instant,
        vararg moves: Triple<GuestServiceRequestStep, String?, Duration>,
    ) {
        recorder.record(hotel, GuestServiceRequestProcess.ID, 1, caseId, start) { GuestServiceRequestCase.start("guest", ids) }
        recorder.record(hotel, GuestServiceRequestProcess.ID, 1, caseId, start.plusSeconds(60)) {
            GuestServiceRequestCase.rehydrate(it)!!.advance(
                GuestServiceRequestStep.SUBMITTED,
                GuestServiceRequestProgress("task-$caseId", "guest", null, "towels"),
                ids,
            )
        }
        moves.forEach { (step, staff, at) ->
            recorder.record(hotel, GuestServiceRequestProcess.ID, 1, caseId, ago(at)) {
                val actor = staff ?: "guest"
                GuestServiceRequestCase.rehydrate(it)!!.advance(step, GuestServiceRequestProgress("task-$caseId", actor, staff, null), ids)
            }
        }
    }

    private fun checkout(
        caseId: String,
        start: Instant,
    ) = recorder.record("hotel", CheckoutProcess.ID, 1, caseId, start) {
        CheckoutCase.open(CheckoutRoom("booking", "room-$caseId", "101"), CheckoutOpening.RECEPTION, "desk", start, ids)
    }

    private val ends =
        setOf(
            "${GuestServiceRequestProcess.ID}/${GuestServiceRequestProcess.END_REQUEST_COMPLETED}",
            "${CheckoutProcess.ID}/${CheckoutProcess.END_CHECKOUT}",
        )
    private val processes = setOf(GuestServiceRequestProcess.ID, CheckoutProcess.ID)

    private fun scope(
        days: Long = 1,
        processIds: Set<String> = processes,
        endless: Set<String> = emptySet(),
        hotel: String = "hotel",
    ): ProcessCaseScope {
        val from = Instant.parse("2026-10-26T00:00:00Z").minus(Duration.ofDays(days - 1))
        return ProcessCaseScope(hotel, processIds, ends, endless, from.minus(Duration.ofDays(30)), now, from)
    }

    private fun seed() {
        request("run", ago(Duration.ofMinutes(55)), Triple(GuestServiceRequestStep.CLAIMED, "s1", Duration.ofMinutes(40)))
        request(
            "done",
            ago(Duration.ofHours(2)),
            Triple(GuestServiceRequestStep.CLAIMED, "s2", Duration.ofMinutes(100)),
            Triple(GuestServiceRequestStep.COMPLETED, "s2", Duration.ofHours(1)),
        )
        request("quit", ago(Duration.ofMinutes(90)), Triple(GuestServiceRequestStep.STAY_ENDED, null, Duration.ofMinutes(30)))
        request(
            "old-done",
            ago(Duration.ofDays(2)),
            Triple(GuestServiceRequestStep.CLAIMED, "s2", Duration.ofDays(2).minusMinutes(5)),
            Triple(GuestServiceRequestStep.COMPLETED, "s2", Duration.ofDays(2).minusMinutes(10)),
        )
        request("stuck", ago(Duration.ofDays(3)))
        requestIn("other", "elsewhere", ago(Duration.ofMinutes(10)))
        checkout("checking-out", ago(Duration.ofMinutes(20)))
    }

    private fun ids(
        scope: ProcessCaseScope,
        status: ProcessCaseStatus? = null,
        search: ProcessCaseSearch? = null,
        page: Int = 0,
        size: Int = 50,
    ) = source.page(scope, status, search, page, size).items.map { it.caseId }

    @Test fun `open cases come first, longest running first, then ended ones, latest end first`() {
        seed()

        val page = source.page(scope(), null, null, 0, 50)

        assertEquals(listOf("stuck", "run", "checking-out", "quit", "done"), page.items.map { it.caseId })
        assertEquals(5, page.total)
        assertEquals(
            listOf(
                ProcessCaseStatus.RUNNING,
                ProcessCaseStatus.RUNNING,
                ProcessCaseStatus.RUNNING,
                ProcessCaseStatus.ABORTED,
                ProcessCaseStatus.COMPLETED,
            ),
            page.items.map { it.status },
        )
    }

    @Test fun `a case reports its start, end, current element, holder and task`() {
        seed()

        val byId = source.page(scope(), null, null, 0, 50).items.associateBy { it.caseId }

        assertEquals(ago(Duration.ofMinutes(55)), byId.getValue("run").startedAt)
        assertEquals(GuestServiceRequestProcess.PERFORM_SERVICE, byId.getValue("run").lastElementId)
        assertEquals("s1", byId.getValue("run").assigneeId)
        assertEquals("task-run", byId.getValue("run").taskId)
        assertNull(byId.getValue("run").endedAt)
        assertEquals(ago(Duration.ofHours(1)), byId.getValue("done").endedAt)
        assertEquals("s2", byId.getValue("done").assigneeId)
        assertEquals(GuestServiceRequestProcess.END_REQUEST_COMPLETED, byId.getValue("done").lastElementId)
        assertEquals(ago(Duration.ofMinutes(30)), byId.getValue("quit").endedAt)
        // A checkout opens at the gateway where reception chooses to send the room to inspection or skip it.
        assertEquals(CheckoutProcess.MERGE_TRIGGER, byId.getValue("checking-out").lastElementId)
    }

    @Test fun `the day range drops ended cases but keeps open ones of any age`() {
        seed()

        assertEquals(listOf("stuck", "run", "checking-out", "quit", "done"), ids(scope(days = 1)))
        assertEquals(listOf("stuck", "run", "checking-out", "quit", "done", "old-done"), ids(scope(days = 7)))
    }

    @Test fun `pages are exact, and a page past the end still reports the total`() {
        seed()

        val second = source.page(scope(), null, null, 1, 2)
        assertEquals(listOf("checking-out", "quit"), second.items.map { it.caseId })
        assertEquals(5, second.total)
        val beyond = source.page(scope(), null, null, 9, 2)
        assertEquals(emptyList<String>(), beyond.items.map { it.caseId })
        assertEquals(5, beyond.total)
    }

    @Test fun `status process and hotel narrow the list`() {
        seed()

        assertEquals(listOf("stuck", "run", "checking-out"), ids(scope(), ProcessCaseStatus.RUNNING))
        assertEquals(listOf("done"), ids(scope(), ProcessCaseStatus.COMPLETED))
        assertEquals(listOf("quit"), ids(scope(), ProcessCaseStatus.ABORTED))
        assertEquals(listOf("checking-out"), ids(scope(processIds = setOf(CheckoutProcess.ID))))
        assertEquals(listOf("elsewhere"), ids(scope(hotel = "other")))
        assertEquals(1, source.page(scope(), ProcessCaseStatus.COMPLETED, null, 0, 1).total)
    }

    @Test fun `an aborted case names the reason its abort recorded`() {
        seed()

        val quit = source.page(scope(), ProcessCaseStatus.ABORTED, null, 0, 5).items.single()

        assertEquals("stay_ended", quit.abortReason)
        assertEquals(ago(Duration.ofMinutes(90)), quit.startedAt)
    }

    @Test fun `search matches a case id prefix, a step the case passed or a person who held it`() {
        seed()

        assertEquals(listOf("done"), ids(scope(), search = ProcessCaseSearch("do", emptySet(), emptySet())))
        assertEquals(
            listOf("run", "done"),
            ids(scope(), search = ProcessCaseSearch("zz", setOf(GuestServiceRequestProcess.PERFORM_SERVICE), emptySet())),
        )
        assertEquals(listOf("done"), ids(scope(), search = ProcessCaseSearch("zz", emptySet(), setOf("s2"))))
        assertEquals(emptyList<String>(), ids(scope(), search = ProcessCaseSearch("zz", emptySet(), emptySet())))
        assertEquals(1, source.page(scope(), null, ProcessCaseSearch("do", emptySet(), emptySet()), 0, 1).total)
    }

    @Test fun `a process that draws no end event cannot tell completion`() {
        seed()

        val unknown = source.page(scope(endless = setOf(CheckoutProcess.ID)), ProcessCaseStatus.UNKNOWN, null, 0, 5)

        assertEquals(listOf("checking-out"), unknown.items.map { it.caseId })
        assertEquals(1, unknown.total)
    }

    @Test fun `visits list each element visit of the page's cases in recorded order`() {
        seed()

        val visits =
            source.visits(
                "hotel",
                listOf(ProcessCaseKey(GuestServiceRequestProcess.ID, "done"), ProcessCaseKey(GuestServiceRequestProcess.ID, "run")),
            )
        val done = visits.getValue(ProcessCaseKey(GuestServiceRequestProcess.ID, "done"))

        assertEquals(GuestServiceRequestProcess.START_SERVICE_NEEDED, done.first().elementId)
        assertEquals(GuestServiceRequestProcess.END_REQUEST_COMPLETED, done.last().elementId)
        val perform = done.single { it.elementId == GuestServiceRequestProcess.PERFORM_SERVICE }
        assertEquals("s2", perform.assigneeId)
        assertNotNull(perform.completedAt)
        assertEquals(ago(Duration.ofHours(1)), perform.completedAt)
        assertNull(
            visits
                .getValue(ProcessCaseKey(GuestServiceRequestProcess.ID, "run"))
                .single {
                    it.elementId ==
                        GuestServiceRequestProcess.PERFORM_SERVICE
                }.completedAt,
        )
        assertEquals(emptyMap<ProcessCaseKey, Any>(), source.visits("other", listOf(ProcessCaseKey(GuestServiceRequestProcess.ID, "done"))))
        assertEquals(emptyMap<ProcessCaseKey, Any>(), source.visits("hotel", emptyList()))
    }
}
