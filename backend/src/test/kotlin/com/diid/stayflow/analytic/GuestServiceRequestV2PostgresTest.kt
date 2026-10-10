package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseClientStepRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.command.RecordGuestServiceRequestProgressCommand
import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.command.StartGuestServiceRequestCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.result.AbandonGuestServiceRequestsResult
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.GuestServiceRequestCaseResult
import com.diid.stayflow.analytic.application.service.AbandonGuestServiceRequestsService
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ProcessCaseAccess
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.RecordGuestServiceRequestProgressService
import com.diid.stayflow.analytic.application.service.RecordProcessStepService
import com.diid.stayflow.analytic.application.service.StartGuestServiceRequestService
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Guest service requests on the seeded version 2 definition: the guest's screens step the case, the task's facts walk
 * the rest, and the cases already running on version 1 keep recording as they always did.
 */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class GuestServiceRequestV2PostgresTest {
    private val now = Instant.parse("2026-11-07T00:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private lateinit var jdbc: JdbcTemplate
    private lateinit var start: StartGuestServiceRequestService
    private lateinit var progress: RecordGuestServiceRequestProgressService
    private lateinit var step: RecordProcessStepService
    private lateinit var events: JdbcProcessEventRepository
    private lateinit var work: SpringAnalyticUnitOfWork
    private lateinit var graphs: ProcessGraphs
    private var actor = AnalyticActor("GUEST", "stay", "hotel")
    private var expiresAt: Instant? = now.plusSeconds(3600)
    private val clientSeqs = mutableMapOf<String, Long>()

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val schema = "analytic_gsr_v2_test"
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        Flyway
            .configure()
            .dataSource(source)
            .schemas(schema)
            .defaultSchema(schema)
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
        work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        events = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        val recorder = ProcessEventRecorder(events, {}, clock, "stayflow", "0.1")
        val processes = JdbcBpmnProcessRepository(jdbc)
        graphs = ProcessGraphs(processes, DomProcessGraphReader())
        jdbc.execute("truncate diflow_outbox,process_case_client_steps,accommodations,accommodation_owner cascade")
        activate(2)
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "gsr2@example.test",
            LoginIdentityFixture.forEmail(jdbc, "gsr2@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','G2','hotel','active','EXTERNAL',now(),now())",
        )
        val subscription =
            object : AnalyticSubscription {
                override fun requireAssigned(accommodationId: String) = assertEquals("hotel", accommodationId)

                override fun includes(
                    accommodationId: String,
                    permission: String,
                ) = true
            }
        start =
            StartGuestServiceRequestService(
                work,
                { actor },
                { expiresAt },
                processes,
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
                subscription,
            )
        progress = RecordGuestServiceRequestProgressService(work, graphs, recorder, AnalyticBoundary())
        step =
            RecordProcessStepService(
                work,
                { actor },
                ProcessCaseAccess({ _, _, _ -> }, { expiresAt }, clock),
                subscription,
                events,
                JdbcProcessCaseClientStepRepository(jdbc),
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
            )
    }

    /** One active row per process (a unique index checks row by row), so the other version goes inactive first. */
    private fun activate(version: Int) {
        jdbc.update("update bpmn_processes set is_active = false where id = 'Process_GuestServiceRequest' and version <> ?", version)
        jdbc.update("update bpmn_processes set is_active = true where id = 'Process_GuestServiceRequest' and version = ?", version)
    }

    private fun failure(block: () -> Unit) = assertThrows(AnalyticOperationException::class.java) { block() }.kind

    private fun guestStep(
        case: GuestServiceRequestCaseResult,
        element: String,
        lifecycle: String,
        next: String? = null,
    ) = step.execute(
        RecordProcessStepCommand("hotel", case.processId, case.caseId, element, lifecycle, next, nextClientSeq(case), null),
    )

    private fun nextClientSeq(case: GuestServiceRequestCaseResult): Long {
        val seq = clientSeqs.getOrDefault(case.caseId, 0L)
        clientSeqs[case.caseId] = seq + 1
        return seq
    }

    private fun fact(
        case: GuestServiceRequestCaseResult,
        step: String,
        actorId: String?,
        staffId: String? = null,
        previousStaffId: String? = null,
    ) = progress.execute(
        RecordGuestServiceRequestProgressCommand(
            "hotel",
            case.caseId,
            step,
            "task",
            actorId,
            now,
            staffId,
            "supplies",
            previousStaffId,
        ),
    )

    private fun firstPick(case: GuestServiceRequestCaseResult) {
        guestStep(case, "Task_BeginRequest", "COMPLETE", "Task_TypeTextRequest")
        guestStep(case, "Task_TypeTextRequest", "START")
    }

    private fun path(case: GuestServiceRequestCaseResult) =
        jdbc
            .queryForList(
                "select element_id || ':' || lifecycle from diflow_outbox where case_id=? order by sequence",
                String::class.java,
                case.caseId,
            ).filterNotNull()

    private fun last(case: GuestServiceRequestCaseResult) = path(case).last()

    private fun sweep(
        at: Instant,
        stays: Map<String, Instant>,
    ): AbandonGuestServiceRequestsResult {
        val swept = Clock.fixed(at, ZoneOffset.UTC)
        return AbandonGuestServiceRequestsService(
            work,
            events,
            { stays[it] },
            graphs,
            ProcessEventRecorder(events, {}, swept, "stayflow", "0.1"),
            swept,
        ).execute()
    }

    @Test fun `a request opens on version 2 when its form is shown and walks the seeded definition to the notice`() {
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(GuestServiceRequestCaseResult("Process_GuestServiceRequest", 2, case.caseId), case)
        assertEquals(
            listOf(
                "StartEvent_ServiceNeeded:COMPLETE",
                "Gateway_RequestEntry:COMPLETE",
                "Task_BeginRequest:SCHEDULE",
                "Task_BeginRequest:START",
            ),
            path(case),
        )
        // The guest picks a category, leaves the form, comes back and picks again.
        firstPick(case)
        guestStep(case, "Task_TypeTextRequest", "ATE_ABORT", "Task_BeginRequest")
        guestStep(case, "Task_BeginRequest", "START")
        firstPick(case)
        fact(case, "submitted", "stay")
        fact(case, "reminded", null)
        fact(case, "escalated", null)
        fact(case, "assigned", "receptionist", "housekeeper")
        fact(case, "completed", "housekeeper")
        assertEquals("Task_NotifyGuestCompletion:SCHEDULE", last(case))
        guestStep(case, "Task_NotifyGuestCompletion", "START")
        guestStep(case, "Task_NotifyGuestCompletion", "COMPLETE")
        assertEquals(
            listOf("Task_NotifyGuestCompletion:START", "Task_NotifyGuestCompletion:COMPLETE", "EndEvent_RequestCompleted:COMPLETE"),
            path(case).takeLast(3),
        )

        assertEquals(listOf(2), jdbc.queryForList("select distinct process_version from diflow_outbox", Int::class.java))
        assertEquals(
            (1..path(case).size).toList(),
            jdbc.queryForList("select sequence from diflow_outbox where case_id=? order by sequence", Int::class.java, case.caseId),
        )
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
        // The back loop and the entry are among the recorded flows.
        assertTrue(flows.any { it["flow"] == "Flow_Back_TypeText_To_RequestEntry" && it["element_id"] == "Gateway_RequestEntry" })
        assertTrue(flows.any { it["flow"] == "Flow_RequestEntry_To_Begin" && it["element_id"] == "Task_BeginRequest" })
        flows.forEach { assertEquals(it["element_id"], it["target"], "flow ${it["flow"]}") }
        // The back loop made a new beginning and a new typing: two instances of each, the first aborted.
        assertEquals(
            listOf(2, 2),
            listOf("Task_BeginRequest", "Task_TypeTextRequest").map {
                jdbc.queryForObject(
                    "select count(distinct element_instance_id) from diflow_outbox where case_id=? and element_id=?",
                    Int::class.java,
                    case.caseId,
                    it,
                )
            },
        )
    }

    @Test fun `a request sent before the screen's steps arrived still gets a typing step`() {
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        fact(case, "submitted", "stay")
        assertEquals(
            listOf(
                "Task_BeginRequest:COMPLETE",
                "Gateway_InputMethod:COMPLETE",
                "Task_TypeTextRequest:SCHEDULE",
                "Task_TypeTextRequest:START",
                "Task_TypeTextRequest:COMPLETE",
            ),
            path(case).drop(4).take(5),
        )
        // The screen's late steps find the token gone on: refused, nothing recorded.
        val before = path(case)
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { firstPick(case) })
        assertEquals(before, path(case))
    }

    @Test fun `the task's facts of a walked case record the claim, the handover and the cancellation as version 1 drew them`() {
        val claimed = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(claimed)
        fact(claimed, "submitted", "stay")
        fact(claimed, "claimed", "housekeeper")
        fact(claimed, "reassigned", "receptionist", "other", previousStaffId = "housekeeper")
        fact(claimed, "released", "other", previousStaffId = "other")
        fact(claimed, "claimed", "third")
        fact(claimed, "completed", "third")
        assertEquals(
            listOf("SCHEDULE", "START", "REASSIGN", "SUSPEND", "RESUME", "COMPLETE"),
            jdbc.queryForList(
                "select lifecycle from diflow_outbox where case_id=? and element_id='Task_PerformService' order by sequence",
                String::class.java,
                claimed.caseId,
            ),
        )
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(distinct element_instance_id) from diflow_outbox where case_id=? and element_id='Task_PerformService'",
                Int::class.java,
                claimed.caseId,
            ),
        )

        val cancelled = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(cancelled)
        fact(cancelled, "submitted", "stay")
        fact(cancelled, "escalated", null)
        fact(cancelled, "cancelled", "stay")
        assertEquals("Task_ReceptionAssignStaff:PI_ABORT", last(cancelled))
    }

    @Test fun `only an active guest starts a case, the request is sent once by its guest, and a later fact never fails the task`() {
        actor = AnalyticActor("STAFF", "staff", "hotel")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { start.execute(StartGuestServiceRequestCommand("hotel")) })
        actor = AnalyticActor("GUEST", "stay", "hotel")
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { fact(case.copy(caseId = "unknown"), "submitted", "stay") },
        )
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { fact(case, "submitted", "other-stay") })
        fact(case, "submitted", "stay")
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { fact(case, "submitted", "stay") })

        // After the request is sent the log only observes: a fact the case cannot take records nothing and fails nothing.
        fact(case, "cancelled", "stay")
        val before = path(case)
        fact(case, "claimed", "housekeeper")
        fact(case, "completed", "housekeeper")
        assertEquals(before, path(case))
    }

    @Test fun `a guest steps only their own walked request, and never the staff's steps`() {
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(case)
        fact(case, "submitted", "stay")
        val before = path(case)
        actor = AnalyticActor("GUEST", "another-stay", "hotel")
        expiresAt = now.plusSeconds(3600)
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { guestStep(case, "Task_NotifyGuestCompletion", "START") })
        actor = AnalyticActor("GUEST", "stay", "hotel")
        // The housekeeping and reception steps follow the task: no screen reports them, and the notice is not yet due.
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { guestStep(case, "Task_PerformService", "START") })
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { guestStep(case, "Task_ReceptionAssignStaff", "START") })
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { guestStep(case, "Task_NotifyGuestCompletion", "START") })
        actor = AnalyticActor("STAFF", "staff", "hotel")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { guestStep(case, "Task_NotifyGuestCompletion", "START") })
        assertEquals(before, path(case))
    }

    @Test fun `a case running on version 1 keeps recording as before and takes no step from a screen`() {
        activate(1)
        val old = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(1, old.processVersion)
        assertEquals(listOf("StartEvent_ServiceNeeded:COMPLETE", "Task_BeginRequest:START"), path(old))
        // Version 2 is published while the guest still has the form open.
        activate(2)
        val fresh = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(2, fresh.processVersion)
        fact(old, "submitted", "stay")
        fact(old, "claimed", "housekeeper")
        fact(old, "completed", "housekeeper")
        assertEquals(
            listOf(
                "Task_BeginRequest:COMPLETE",
                "Gateway_InputMethod:COMPLETE",
                "Task_TypeTextRequest:START",
                "Task_TypeTextRequest:COMPLETE",
                "Gateway_MergeRequestInput:COMPLETE",
                "Task_LocateRoomAndFilterStaff:START",
                "Task_LocateRoomAndFilterStaff:COMPLETE",
                "Task_BroadcastRequest:START",
                "Task_BroadcastRequest:COMPLETE",
                "Gateway_AwaitFirstClaim:COMPLETE",
                "Event_TaskClaimed:COMPLETE",
                "Task_PerformService:START",
                "Task_PerformService:COMPLETE",
                "Task_NotifyGuestCompletion:START",
                "Task_NotifyGuestCompletion:COMPLETE",
                "EndEvent_RequestCompleted:COMPLETE",
            ),
            path(old).drop(2),
        )
        assertEquals(
            listOf(1),
            jdbc.queryForList("select distinct process_version from diflow_outbox where case_id=?", Int::class.java, old.caseId),
        )
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure {
                guestStep(old, "Task_BeginRequest", "COMPLETE", "Task_TypeTextRequest")
            },
        )
        // A v1 case still fails its task when it cannot take the step, and has no notice for the guest to see.
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { fact(old, "claimed", "housekeeper") })
        val ended = path(old)
        fact(old, "completion_seen", "stay")
        assertEquals(ended, path(old))
    }

    @Test fun `the guest seeing the completion is the notice, taken once and only when it is due`() {
        val case = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(case)
        fact(case, "submitted", "stay")
        // Nothing is completed yet, so there is nothing to see.
        val waiting = path(case)
        fact(case, "completion_seen", "stay")
        assertEquals(waiting, path(case))
        fact(case, "claimed", "housekeeper")
        fact(case, "completed", "housekeeper")
        assertEquals("Task_NotifyGuestCompletion:SCHEDULE", last(case))
        fact(case, "completion_seen", "stay")
        assertEquals(
            listOf("Task_NotifyGuestCompletion:START", "Task_NotifyGuestCompletion:COMPLETE", "EndEvent_RequestCompleted:COMPLETE"),
            path(case).takeLast(3),
        )
        assertEquals(
            listOf("stay", "stay"),
            jdbc.queryForList(
                "select actor_id from diflow_outbox where case_id=? and element_id='Task_NotifyGuestCompletion' " +
                    "and lifecycle in ('START','COMPLETE') order by sequence",
                String::class.java,
                case.caseId,
            ),
        )
        // Seeing it again, or after the screen already stepped the notice, adds nothing.
        val done = path(case)
        fact(case, "completion_seen", "stay")
        assertEquals(done, path(case))

        val stepped = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(stepped)
        fact(stepped, "submitted", "stay")
        fact(stepped, "claimed", "housekeeper")
        fact(stepped, "completed", "housekeeper")
        guestStep(stepped, "Task_NotifyGuestCompletion", "START")
        fact(stepped, "completion_seen", "stay")
        assertEquals(
            listOf("Task_NotifyGuestCompletion:START", "Task_NotifyGuestCompletion:COMPLETE", "EndEvent_RequestCompleted:COMPLETE"),
            path(stepped).takeLast(3),
        )
    }

    @Test fun `a form left open is aborted where its token waits once the stay ends or the window passes, and nothing else is`() {
        val shown = start.execute(StartGuestServiceRequestCommand("hotel"))
        val typing = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(typing)
        val backed = start.execute(StartGuestServiceRequestCommand("hotel"))
        firstPick(backed)
        guestStep(backed, "Task_TypeTextRequest", "ATE_ABORT", "Task_BeginRequest")
        val sent = start.execute(StartGuestServiceRequestCommand("hotel"))
        fact(sent, "submitted", "stay")
        actor = AnalyticActor("GUEST", "gone", "hotel")
        val ended = start.execute(StartGuestServiceRequestCommand("hotel"))
        val stays = mapOf("stay" to now.plusSeconds(7200), "gone" to now.plusSeconds(300))
        val sentBefore = path(sent)

        assertEquals(AbandonGuestServiceRequestsResult(1, emptyList()), sweep(now.plusSeconds(600), stays))
        assertEquals("Task_BeginRequest:PI_ABORT", last(ended))
        assertEquals("stay_ended", reason(ended))

        assertEquals(AbandonGuestServiceRequestsResult(3, emptyList()), sweep(now.plusSeconds(1800), stays))
        assertEquals("Task_BeginRequest:PI_ABORT", last(shown))
        assertEquals("Task_TypeTextRequest:PI_ABORT", last(typing))
        assertEquals("Task_BeginRequest:PI_ABORT", last(backed))
        listOf(shown, typing, backed).forEach { assertEquals("idle_timeout", reason(it)) }
        assertEquals(sentBefore, path(sent))
        assertEquals(AbandonGuestServiceRequestsResult(0, emptyList()), sweep(now.plusSeconds(3600), stays))
        // An aborted case takes no submission; the screen starts a new case.
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { fact(shown, "submitted", "stay") })
    }

    @Test fun `the sweep serves a case of version 1 and a case of version 2 side by side`() {
        activate(1)
        val old = start.execute(StartGuestServiceRequestCommand("hotel"))
        activate(2)
        val fresh = start.execute(StartGuestServiceRequestCommand("hotel"))
        assertEquals(
            AbandonGuestServiceRequestsResult(2, emptyList()),
            sweep(now.plusSeconds(1800), mapOf("stay" to now.plusSeconds(7200))),
        )
        assertEquals("Task_BeginRequest:PI_ABORT", last(old))
        assertEquals("Task_BeginRequest:PI_ABORT", last(fresh))
    }

    private fun reason(case: GuestServiceRequestCaseResult) =
        jdbc.queryForObject(
            "select attributes->>'reason' from diflow_outbox where case_id=? order by sequence desc limit 1",
            String::class.java,
            case.caseId,
        )
}
