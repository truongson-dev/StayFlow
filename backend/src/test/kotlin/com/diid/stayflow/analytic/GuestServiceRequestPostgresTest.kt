package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.command.RecordGuestServiceRequestProgressCommand
import com.diid.stayflow.analytic.application.command.StartGuestServiceRequestCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.result.AbandonGuestServiceRequestsResult
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.GuestServiceRequestCaseResult
import com.diid.stayflow.analytic.application.service.AbandonGuestServiceRequestsService
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.RecordGuestServiceRequestProgressService
import com.diid.stayflow.analytic.application.service.StartGuestServiceRequestService
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class GuestServiceRequestPostgresTest {
    private val now = Instant.parse("2026-09-17T00:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private lateinit var jdbc: JdbcTemplate
    private lateinit var start: StartGuestServiceRequestService
    private lateinit var progress: RecordGuestServiceRequestProgressService
    private lateinit var events: JdbcProcessEventRepository
    private lateinit var work: SpringAnalyticUnitOfWork
    private lateinit var graphs: ProcessGraphs
    private var actor = AnalyticActor("GUEST", "stay", "hotel")
    private var expiresAt: Instant? = now.plusSeconds(3600)

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped =
            url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_case_test"
        val source =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(source)
            .schemas("analytic_case_test")
            .defaultSchema("analytic_case_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
        work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        val repository = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        events = repository
        val recorder = ProcessEventRecorder(repository, {}, clock, "stayflow", "0.1")
        graphs = ProcessGraphs(JdbcBpmnProcessRepository(jdbc), DomProcessGraphReader())
        jdbc.execute("truncate diflow_outbox,accommodations,accommodation_owner cascade")
        // One active row per process (a unique index checks row by row), so the newer versions go inactive first.
        jdbc.update("update bpmn_processes set is_active = false where version <> 1")
        jdbc.update("update bpmn_processes set is_active = true where version = 1")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "case@example.test",
            LoginIdentityFixture.forEmail(jdbc, "case@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','CS','hotel','active','EXTERNAL',now(),now())",
        )
        start =
            StartGuestServiceRequestService(
                work,
                { actor },
                { expiresAt },
                JdbcBpmnProcessRepository(jdbc),
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
                object : AnalyticSubscription {
                    override fun requireAssigned(accommodationId: String) = assertEquals("hotel", accommodationId)

                    override fun includes(
                        accommodationId: String,
                        permission: String,
                    ) = error("Guest requests read no plan feature")
                },
            )
        progress = RecordGuestServiceRequestProgressService(work, graphs, recorder, AnalyticBoundary())
    }

    /** The BPMN-02 sweep as it runs at [at], with each guest's stay ending at [stays]. */
    private fun sweep(
        at: Instant,
        stays: Map<String, Instant>,
    ): AbandonGuestServiceRequestsResult {
        val clock = Clock.fixed(at, ZoneOffset.UTC)
        return AbandonGuestServiceRequestsService(
            work,
            events,
            { stays[it] },
            graphs,
            ProcessEventRecorder(events, {}, clock, "stayflow", "0.1"),
            clock,
        ).execute()
    }

    private fun last(caseId: String) =
        jdbc.queryForMap(
            "select element_id, lifecycle, actor_id, attributes->>'reason' reason, sequence from diflow_outbox " +
                "where case_id=? order by sequence desc limit 1",
            caseId,
        )

    private fun failure(block: () -> Unit) = assertThrows(AnalyticOperationException::class.java) { block() }.kind

    private fun record(
        case: GuestServiceRequestCaseResult,
        step: String,
        actorId: String?,
        staffId: String? = null,
        caseId: String = case.caseId,
        previousStaffId: String? = null,
    ) = progress.execute(
        RecordGuestServiceRequestProgressCommand(
            "hotel",
            caseId,
            step,
            "task",
            actorId,
            now.plusSeconds(60),
            staffId,
            "supplies",
            previousStaffId,
        ),
    )

    @Test fun `every recorded path follows the seeded BPMN definition`() {
        val claimed = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(GuestServiceRequestCaseResult("Process_GuestServiceRequest", 1, claimed.caseId), claimed)
        record(claimed, "submitted", "stay")
        record(claimed, "claimed", "housekeeper")
        record(claimed, "completed", "housekeeper")
        val assigned = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(assigned, "submitted", "stay")
        record(assigned, "reminded", null)
        record(assigned, "escalated", null)
        record(assigned, "assigned", "receptionist", "housekeeper")
        val skipped = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(skipped, "submitted", "stay")
        record(skipped, "assigned", "receptionist", "housekeeper")
        val dispatched = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(dispatched, "submitted", "stay")
        record(dispatched, "dispatched", "receptionist", "housekeeper")
        val secondClaim = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(secondClaim, "submitted", "stay")
        record(secondClaim, "reminded", null)
        record(secondClaim, "claimed", "housekeeper")
        val cancelled = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(cancelled, "submitted", "stay")
        record(cancelled, "escalated", null)
        record(cancelled, "cancelled", "stay")
        val handed = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(handed, "submitted", "stay")
        record(handed, "claimed", "housekeeper")
        record(handed, "reassigned", "receptionist", "other", previousStaffId = "housekeeper")
        record(handed, "released", null, previousStaffId = "other")
        record(handed, "claimed", "third")
        record(handed, "completed", "third")

        assertEquals(listOf(1), jdbc.queryForList("select distinct process_version from diflow_outbox", Int::class.java))
        // Every recorded element exists in the seeded definition and every incoming flow targets the element it enters.
        assertEquals(
            0,
            jdbc.queryForObject(
                "select count(*) from diflow_outbox o join bpmn_processes p on p.id=o.process_id " +
                    "and p.version=o.process_version where not xpath_exists('//*[@id=\"' || o.element_id || '\"]', p.bpmn_file)",
                Int::class.java,
            ),
        )
        val flows =
            jdbc.queryForList(
                "select o.element_id, f.flow, (xpath('//*[@id=\"' || f.flow || '\"]/@targetRef', p.bpmn_file))[1]::text target " +
                    "from diflow_outbox o join bpmn_processes p on p.id=o.process_id and " +
                    "p.version=o.process_version cross join unnest(o.incoming_flow_ids) f(flow)",
            )
        assertTrue(flows.size > 30)
        flows.forEach { assertEquals(it["element_id"], it["target"], "flow ${it["flow"]}") }
        assertEquals(
            listOf(true, true, true, true),
            jdbc.queryForList(
                "select (attributes->>'reminder_skipped')::boolean from diflow_outbox where case_id=? " +
                    "and attributes->>'reminder_skipped' is not null order by sequence",
                Boolean::class.java,
                skipped.caseId,
            ),
        )
        // Dispatched before the deadline: the escalation timer is marked as never reached, unlike the late assignment above.
        assertEquals(
            listOf("Timer_EscalationDue"),
            jdbc.queryForList(
                "select element_id from diflow_outbox where case_id=? and (attributes->>'escalation_skipped')::boolean",
                String::class.java,
                dispatched.caseId,
            ),
        )
        assertEquals(
            0,
            jdbc.queryForObject(
                "select count(*) from diflow_outbox where case_id=? and attributes->>'escalation_skipped' is not null",
                Int::class.java,
                skipped.caseId,
            ),
        )
        assertEquals(
            listOf(
                "EndEvent_RequestCompleted",
                "Task_PerformService",
                "Task_PerformService",
                "Task_PerformService",
                "Task_ReceptionAssignStaff",
            ),
            listOf(claimed, assigned, skipped, secondClaim, cancelled).map {
                jdbc.queryForObject(
                    "select element_id from diflow_outbox where case_id=? order by sequence desc limit 1",
                    String::class.java,
                    it.caseId,
                )
            },
        )
        assertEquals(
            "PI_ABORT",
            jdbc.queryForObject(
                "select lifecycle from diflow_outbox where case_id=? order by sequence desc limit 1",
                String::class.java,
                cancelled.caseId,
            ),
        )
    }

    @Test fun `a handed-over service stays one performed instance from first start to completion`() {
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(case, "submitted", "stay")
        record(case, "claimed", "housekeeper")
        record(case, "reassigned", "receptionist", "other", previousStaffId = "housekeeper")
        record(case, "released", "other", previousStaffId = "other")
        record(case, "assigned", "receptionist", "third")
        record(case, "completed", "third")
        assertEquals(
            listOf(
                "START:housekeeper:",
                "REASSIGN:receptionist:housekeeper",
                "SUSPEND:other:other",
                "REASSIGN:receptionist:",
                "RESUME:third:",
                "COMPLETE:third:",
            ),
            jdbc.queryForList(
                "select lifecycle || ':' || actor_id || ':' || coalesce(attributes->>'from_staff_id', '') from diflow_outbox " +
                    "where case_id=? and element_id='Task_PerformService' order by sequence",
                String::class.java,
                case.caseId,
            ),
        )
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(distinct element_instance_id) from diflow_outbox where case_id=? and element_id='Task_PerformService'",
                Int::class.java,
                case.caseId,
            ),
        )
    }

    @Test fun `only an active guest starts a case and only a started case accepts progress`() {
        actor = AnalyticActor("STAFF", "staff", "hotel")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { start.execute(StartGuestServiceRequestCommand("hotel")) })
        actor = AnalyticActor("GUEST", "stay", "hotel")
        expiresAt = now
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { start.execute(StartGuestServiceRequestCommand("hotel")) })
        expiresAt = now.plusSeconds(60)
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure { record(case, "submitted", "stay", caseId = "unknown") })
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { record(case, "submitted", "other-stay") })
        record(case, "submitted", "stay")
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { record(case, "submitted", "stay") })
        assertEquals(12, jdbc.queryForObject("select count(*) from diflow_outbox where case_id=?", Int::class.java, case.caseId))
        assertEquals(
            (1..12).toList(),
            jdbc.queryForList("select sequence from diflow_outbox where case_id=? order by sequence", Int::class.java, case.caseId),
        )

        jdbc.update("update bpmn_processes set is_active=false")
        assertEquals(AnalyticOperationFailureKind.UNAVAILABLE, failure { start.execute(StartGuestServiceRequestCommand("hotel")) })
        jdbc.update("update bpmn_processes set is_active=true where version=1")
    }

    @Test fun `a case left at entry is aborted there once its stay ends or its idle window passes, and nothing else is`() {
        val kept = start.execute(StartGuestServiceRequestCommand("hotel"))
        val submitted = start.execute(StartGuestServiceRequestCommand("hotel"))
        record(submitted, "submitted", "stay")
        actor = AnalyticActor("GUEST", "gone", "hotel")
        val ended = start.execute(StartGuestServiceRequestCommand("hotel"))
        val sequences = listOf(kept, submitted).associate { it.caseId to last(it.caseId)["sequence"] }
        val stays = mapOf("stay" to now.plusSeconds(7200), "gone" to now.plusSeconds(300))

        // Ten minutes in, only the guest whose stay is over loses the form it left open.
        assertEquals(AbandonGuestServiceRequestsResult(1, emptyList()), sweep(now.plusSeconds(600), stays))
        assertEquals(
            mapOf(
                "element_id" to "Task_BeginRequest",
                "lifecycle" to "PI_ABORT",
                "actor_id" to null,
                "reason" to "stay_ended",
                "sequence" to 3,
            ),
            last(ended.caseId),
        )
        sequences.forEach { (case, sequence) -> assertEquals(sequence, last(case)["sequence"]) }

        // At thirty minutes the open form of a guest still in house times out; a submitted request is no entry.
        assertEquals(AbandonGuestServiceRequestsResult(1, emptyList()), sweep(now.plusSeconds(1800), stays))
        assertEquals(
            listOf("Task_BeginRequest", "PI_ABORT", null, "idle_timeout"),
            last(kept.caseId).let { listOf(it["element_id"], it["lifecycle"], it["actor_id"], it["reason"]) },
        )
        assertEquals(sequences[submitted.caseId], last(submitted.caseId)["sequence"])
        assertEquals(AbandonGuestServiceRequestsResult(0, emptyList()), sweep(now.plusSeconds(3600), stays))
        // An aborted case takes no submission; the PWA starts a new case for a form it kept too long.
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { record(kept, "submitted", "stay") })
    }
}
