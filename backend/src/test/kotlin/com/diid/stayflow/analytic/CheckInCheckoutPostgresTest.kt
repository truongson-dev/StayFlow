package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseSubjectRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.command.CheckInDeclarationInput
import com.diid.stayflow.analytic.application.command.CheckoutRoomInput
import com.diid.stayflow.analytic.application.command.RecordCheckInProcessCommand
import com.diid.stayflow.analytic.application.command.RecordCheckoutInspectionProgressCommand
import com.diid.stayflow.analytic.application.command.RecordCheckoutProgressCommand
import com.diid.stayflow.analytic.application.port.outbound.CheckoutMoneyMoved
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.CheckoutCaseResult
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ApplyProcessStepsService
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.RecordCheckInProcessService
import com.diid.stayflow.analytic.application.service.RecordCheckoutInspectionProgressService
import com.diid.stayflow.analytic.application.service.RecordCheckoutProgressService
import com.diid.stayflow.analytic.domain.model.CheckInProcess
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessCaseReferenceType
import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** BPMN-04 against the seeded check-in and checkout definitions: every recorded path exists in its XML. */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class CheckInCheckoutPostgresTest {
    private val start = Instant.parse("2026-09-26T03:00:00Z")
    private val clock = Clock.fixed(start.plusSeconds(86_400), ZoneOffset.UTC)
    private var at = start
    private var moved = CheckoutMoneyMoved(0, 0, 0, null)
    private lateinit var jdbc: JdbcTemplate
    private lateinit var work: SpringAnalyticUnitOfWork
    private lateinit var recorder: ProcessEventRecorder
    private lateinit var subjects: JdbcProcessCaseSubjectRepository
    private lateinit var checkIn: RecordCheckInProcessService
    private lateinit var checkout: RecordCheckoutProgressService
    private lateinit var inspection: RecordCheckoutInspectionProgressService

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped = url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_checkout_test"
        val source =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(source)
            .schemas("analytic_checkout_test")
            .defaultSchema("analytic_checkout_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
        work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        val events = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        recorder = ProcessEventRecorder(events, {}, clock, "stayflow", "0.1")
        val processes = JdbcBpmnProcessRepository(jdbc)
        subjects = JdbcProcessCaseSubjectRepository(jdbc)
        jdbc.execute("truncate diflow_outbox,process_case_subjects,accommodations,accommodation_owner cascade")
        activeVersions()
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "checkout@example.test",
            LoginIdentityFixture.forEmail(jdbc, "checkout@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','CO','hotel','active','EXTERNAL',now(),now())",
        )
        val graphs = ProcessGraphs(processes, DomProcessGraphReader())
        val apply = ApplyProcessStepsService(work, events, graphs, recorder)
        checkIn = RecordCheckInProcessService(work, processes, apply, recorder)
        checkout = RecordCheckoutProgressService(work, processes, subjects, { _, _, _, _ -> moved }, recorder, AnalyticBoundary(), graphs)
        inspection = RecordCheckoutInspectionProgressService(work, recorder, AnalyticBoundary())
    }

    private fun next(seconds: Long = 60): Instant {
        at = at.plusSeconds(seconds)
        return at
    }

    private fun checkedIn(
        bookingRoomId: String,
        declarations: List<CheckInDeclarationInput>,
    ) = checkIn.execute(
        RecordCheckInProcessCommand(
            "hotel",
            "booking",
            bookingRoomId,
            "room-$bookingRoomId",
            "stay-$bookingRoomId",
            "DIRECT",
            "clerk",
            next(),
            declarations,
            false,
            false,
            2,
            0,
            0,
            at.plusSeconds(86_400),
        ),
    )

    private fun arrivals(caseId: String) =
        recorder.record("hotel", CheckInProcess.ID, 2, caseId, clock.instant()) {
            listOf(
                ProcessEventDraft(
                    CheckInProcess.START_GUEST_ARRIVES,
                    "start-$caseId",
                    ProcessLifecycle.COMPLETE,
                    emptyList(),
                    "clerk",
                    ProcessCaseReference(ProcessCaseReferenceType.BOOKING, "booking").attributes(),
                ),
            )
        }

    private fun events(caseId: String) = jdbc.queryForObject("select count(*) from diflow_outbox where case_id=?", Int::class.java, caseId)

    @Test fun `a check-in whose case cannot take it is refused as a value and the booking transaction still commits`() {
        work.execute { arrivals("screen-case") }
        val outcome =
            work.execute {
                val result =
                    checkIn.execute(
                        RecordCheckInProcessCommand(
                            "hotel",
                            "booking",
                            "room-1",
                            "101",
                            "stay-1",
                            "DIRECT",
                            "clerk",
                            clock.instant(),
                            emptyList(),
                            false,
                            true,
                            2,
                            0,
                            0,
                            clock.instant().plusSeconds(86_400),
                            "screen-case",
                        ),
                    )
                // What the booking writes after the process log has been told: it must still be there.
                arrivals("after-the-refusal")
                result
            }
        assertTrue(outcome is ProcessFactOutcome.Refused, outcome.toString())
        assertEquals("screen-case", (outcome as ProcessFactOutcome.Refused).caseId)
        assertEquals(1, events("screen-case"))
        assertEquals(1, events("after-the-refusal"))
    }

    private fun step(
        step: String,
        vararg rooms: String,
        bookingRooms: Int? = null,
        trigger: String? = null,
        balance: Long? = null,
        completed: Set<String> = emptySet(),
        booking: String = "booking",
    ): List<CheckoutCaseResult> =
        checkout
            .execute(
                RecordCheckoutProgressCommand(
                    "hotel",
                    booking,
                    step,
                    rooms.map { CheckoutRoomInput(it, "room-$it", it in completed) },
                    "clerk",
                    next(),
                    bookingRooms,
                    trigger,
                    balance,
                    lines = 1,
                    extrasTotal = 100_000,
                    lateSurcharge = 0,
                ),
            ).cases

    /** Opens the rooms' checkout cases, then draws reception's choice: [inspection] true sends them, false skips, null leaves it open. */
    private fun open(
        inspection: Boolean?,
        vararg rooms: String,
        bookingRooms: Int? = null,
        trigger: String? = null,
        booking: String = "booking",
    ): List<CheckoutCaseResult> {
        val opened = step("opened", *rooms, bookingRooms = bookingRooms, trigger = trigger, booking = booking)
        when (inspection) {
            true -> step("inspection_requested", *rooms, bookingRooms = bookingRooms, booking = booking)
            false -> step("inspection_skipped", *rooms, bookingRooms = bookingRooms, booking = booking)
            null -> Unit
        }
        return opened
    }

    private fun inspect(
        case: CheckoutCaseResult,
        step: String,
        actorId: String?,
        staffId: String? = null,
        previousStaffId: String? = null,
    ) = inspection.execute(
        RecordCheckoutInspectionProgressCommand(
            "hotel",
            case.caseId,
            step,
            "task-${case.bookingRoomId}",
            actorId,
            next(),
            staffId,
            previousStaffId,
        ),
    )

    private fun elements(caseId: String): List<String> =
        jdbc
            .queryForList(
                "select lifecycle || ':' || element_id from diflow_outbox where case_id=? order by sequence",
                String::class.java,
                caseId,
            ).map { it!! }

    private fun cases(processId: String): List<String> =
        jdbc.queryForList("select distinct case_id from diflow_outbox where process_id=?", String::class.java, processId).map { it!! }

    /** Every recorded element exists in its seeded definition and every incoming flow enters the element it names. */
    private fun assertFollowsDefinitions() {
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
        assertTrue(flows.isNotEmpty())
        flows.forEach { assertEquals(it["element_id"], it["target"], "flow ${it["flow"]}") }
        // A case's events never go back in time.
        assertEquals(
            0,
            jdbc.queryForObject(
                "select count(*) from (select occurred_at < lag(occurred_at) over (partition by case_id order by sequence) back " +
                    "from diflow_outbox) e where back",
                Int::class.java,
            ),
        )
    }

    @Test fun `the seeded definitions are active, with check-in at version 2 and version 1 kept for the cases it draws`() {
        for (
        (id, version, process) in
        listOf(
            Triple("Process_CheckIn", 2, "StartEvent_GuestArrives"),
            Triple("Process_CheckIn", 1, "StartEvent_GuestArrives"),
            Triple("Process_Checkout", 1, "Start_CheckoutRequest"),
        )
        ) {
            assertEquals(
                true,
                jdbc.queryForObject(
                    "select xpath_exists('//*[local-name()=''process'' and @id=''$id'']', bpmn_file) " +
                        "and xpath_exists('//*[local-name()=''startEvent'' and @id=''$process'']', bpmn_file) " +
                        "from bpmn_processes where id=? and version=?",
                    Boolean::class.java,
                    id,
                    version,
                ),
            )
        }
        assertEquals(
            listOf("Process_CheckIn" to 2, "Process_Checkout" to 1),
            jdbc
                .queryForList(
                    "select id,version from bpmn_processes where is_active and id in ('Process_CheckIn','Process_Checkout') order by id",
                ).map { it["id"] as String to it["version"] as Int },
        )
    }

    @Test fun `a check-in is drawn with version 1 while version 2 is the active one`() {
        checkedIn("typed", emptyList())
        assertEquals(
            listOf(1),
            jdbc.queryForList("select distinct process_version from diflow_outbox where process_id='Process_CheckIn'", Int::class.java),
        )
        assertFollowsDefinitions()
    }

    @Test fun `every check-in path is one finished case following the seeded definition`() {
        val declared = start.minusSeconds(3600)
        checkedIn("typed", emptyList())
        checkedIn("pwa", listOf(CheckInDeclarationInput(declared, start.plusSeconds(90), null, 3)))
        checkedIn("corrected", listOf(CheckInDeclarationInput(declared, start.plusSeconds(150), start.plusSeconds(170), 1)))
        val ended = cases("Process_CheckIn")
        assertEquals(3, ended.size)
        ended.forEach { assertEquals("COMPLETE:EndEvent_GuestGrantedAccess", elements(it).last()) }
        val paths =
            jdbc
                .queryForList(
                    "select attributes->>'booking_room_id' room, string_agg(element_id, ',' order by sequence) path " +
                        "from diflow_outbox where process_id='Process_CheckIn' group by 1",
                ).associate { it["room"] as String to it["path"] as String }
        assertTrue("Task_ReceptionistInputInfo" in paths.getValue("typed"))
        assertTrue("Task_AddGuestToGroup" in paths.getValue("pwa"))
        assertTrue("Task_EditGuestInfo" in paths.getValue("corrected") && "Task_EditGuestInfo" !in paths.getValue("pwa"))
        // The case starts at the desk's first read of the declaration.
        assertEquals(
            start.plusSeconds(150),
            jdbc
                .queryForObject(
                    "select min(occurred_at) from diflow_outbox where attributes->>'booking_room_id'='corrected'",
                    java.sql.Timestamp::class.java,
                )!!
                .toInstant(),
        )
        assertFollowsDefinitions()
    }

    @Test fun `a booking's checkout is one case per room from the guest's request through inspection, payment and finalize`() {
        // The guest asks to leave room one; the desk then starts the whole booking's checkout: room one keeps its case.
        val guest = step("opened", "one", trigger = "guest").single()
        val booking = step("opened", "one", "two", bookingRooms = 2, trigger = "reception")
        assertEquals(guest, booking.first())
        val two = booking.last()
        assertNotEquals(guest.caseId, two.caseId)
        // The case waits at the merge until the desk chooses; sending draws the inspection and returns the cases the tasks join.
        assertEquals(booking, step("inspection_requested", "one", "two", bookingRooms = 2))
        assertEquals(1, elements(guest.caseId).count { it == "COMPLETE:Start_CheckoutRequest" })

        // Room one: claimed, released, claimed again, reassigned and completed. Room two: escalated and assigned.
        inspect(guest, "submitted", "stay")
        inspect(guest, "claimed", "housekeeper")
        inspect(guest, "released", null, previousStaffId = "housekeeper")
        inspect(guest, "claimed", "other")
        inspect(guest, "reassigned", "lead", "third", "other")
        inspect(guest, "completed", "third")
        inspect(two, "reminded", null)
        inspect(two, "escalated", null)
        inspect(two, "assigned", "clerk", "housekeeper")
        assertEquals(
            listOf(
                "START:Task_CheckRoom",
                "SUSPEND:Task_CheckRoom",
                "RESUME:Task_CheckRoom",
                "REASSIGN:Task_CheckRoom",
                "COMPLETE:Task_CheckRoom",
            ),
            elements(guest.caseId).filter { it.endsWith("Task_CheckRoom") },
        )
        // The desk goes on without the inspection still open in room two, which is withdrawn; room one is past it.
        step("inspection_skipped", "one", "two", bookingRooms = 2)
        assertTrue("WITHDRAW:Task_CheckRoom" in elements(two.caseId))
        assertTrue(elements(guest.caseId).none { it.startsWith("WITHDRAW") })
        step("charges_recorded", "one", "two", bookingRooms = 2)
        // A key returned on an unsettled folio waits; once settled the payment is drawn on every room.
        step("key_returned", "one", "two", bookingRooms = 2, balance = 50_000)
        moved = CheckoutMoneyMoved(150_000, 0, 0, at)
        step("key_returned", "one", "two", bookingRooms = 2, balance = 0)
        step("finalized", "one", "two", bookingRooms = 2)
        for (case in listOf(guest, two)) {
            val path = elements(case.caseId)
            assertEquals("COMPLETE:End_Checkout", path.last())
            assertEquals(1, path.count { it == "START:Task_CollectPayment" })
        }
        assertEquals(0, jdbc.queryForObject("select count(*) from process_case_subjects where closed_at is null", Int::class.java))
        // Booking-level steps carry booking_rooms on every room's case: counted once per booking and element.
        assertEquals(
            listOf(1),
            jdbc.queryForList(
                "select count(distinct attributes->>'booking_id') from diflow_outbox where element_id='Task_PrintInvoiceConfirm' " +
                    "and lifecycle='COMPLETE' and (attributes->>'booking_rooms')::int = 2 group by element_id",
                Int::class.java,
            ),
        )
        // Steps after the end draw nothing and open nothing.
        val recorded = jdbc.queryForObject("select count(*) from diflow_outbox", Int::class.java)
        assertEquals(emptyList<CheckoutCaseResult>(), step("finalized", "one", "two", bookingRooms = 2))
        inspect(guest, "completed", "third")
        assertEquals(recorded, jdbc.queryForObject("select count(*) from diflow_outbox", Int::class.java))
        assertFollowsDefinitions()
    }

    @Test fun `the balance takes the transfer, refund or settled branch and a room leaves alone`() {
        val transfer = open(false, "transfer", trigger = "reception", booking = "b1").single()
        step("charges_recorded", "transfer", bookingRooms = 1, booking = "b1")
        moved = CheckoutMoneyMoved(0, 400_000, 0, at)
        step("key_returned", "transfer", bookingRooms = 1, balance = 0, booking = "b1")
        step("finalized", "transfer", bookingRooms = 1, booking = "b1")
        assertTrue("START:Task_TransferToReceivable" in elements(transfer.caseId))

        // The key comes back while a refund is owed: the refund is drawn at finalize.
        val refund = open(false, "refund", trigger = "reception", booking = "b2").single()
        step("charges_recorded", "refund", bookingRooms = 1, booking = "b2")
        step("key_returned", "refund", bookingRooms = 1, balance = -50_000, booking = "b2")
        moved = CheckoutMoneyMoved(0, 0, 50_000, next())
        step("finalized", "refund", bookingRooms = 1, booking = "b2")
        assertTrue("START:Task_RefundPayment" in elements(refund.caseId))
        assertEquals("COMPLETE:End_Checkout", elements(refund.caseId).last())

        val settled = open(false, "settled", trigger = "guest", booking = "b3").single()
        step("charges_recorded", "settled", bookingRooms = 1, booking = "b3")
        moved = CheckoutMoneyMoved(0, 0, 0, null)
        step("key_returned", "settled", bookingRooms = 1, balance = 0, booking = "b3")
        step("finalized", "settled", bookingRooms = 1, booking = "b3")
        assertTrue(
            elements(settled.caseId).none {
                it.contains("Task_CollectPayment") || it.contains("Task_RefundPayment") ||
                    it.contains("Receivable")
            },
        )
        assertTrue("COMPLETE:Gateway_MergePayment" in elements(settled.caseId))

        // B40: a room checked out alone without a case opens and ends one in the same step.
        val alone = step("room_checked_out", "alone", booking = "b4").single()
        val path = elements(alone.caseId)
        assertTrue("START:Task_ReceptionCheckOutRoom" in path && "COMPLETE:Gateway_CheckoutScope" in path)
        assertTrue(path.none { it.contains("Task_PrintInvoiceConfirm") })
        assertEquals("COMPLETE:End_Checkout", path.last())
        assertEquals(0, jdbc.queryForObject("select count(*) from process_case_subjects where closed_at is null", Int::class.java))
        assertFollowsDefinitions()
    }

    @Test fun `inspection SLA observations stop after desk confirmation and never enter a reopened checkout case`() {
        val first = open(true, "room", trigger = "reception").single()
        inspect(first, "claimed", "worker")
        val instance =
            jdbc.queryForObject(
                "select element_instance_id from diflow_outbox where case_id=? and element_id='Task_CheckRoom' and lifecycle='START'",
                String::class.java,
                first.caseId,
            )
        inspect(first, "processing_reminded", null, "worker")
        inspect(first, "processing_overdue", null, "worker")
        assertEquals(
            2,
            jdbc.queryForObject(
                "select count(*) from diflow_outbox where case_id=? and lifecycle='OBSERVE' and element_instance_id=? and attributes->>'assignee_id'='worker'",
                Int::class.java,
                first.caseId,
                instance,
            ),
        )
        step("inspection_skipped", "room", bookingRooms = 1)
        val confirmed = elements(first.caseId)
        inspect(first, "processing_overdue", null, "worker")
        assertEquals(confirmed, elements(first.caseId))
        step("cancelled", "room", bookingRooms = 1)
        val aborted = elements(first.caseId)
        val second = open(true, "room", trigger = "reception").single()
        assertNotEquals(first.caseId, second.caseId)
        val reopened = elements(second.caseId)
        inspect(first, "processing_reminded", null, "worker")
        inspect(first, "completed", "worker")
        assertEquals(aborted, elements(first.caseId))
        assertEquals(reopened, elements(second.caseId))
        inspect(second, "claimed", "worker")
        inspect(second, "processing_overdue", null, "worker")
        assertEquals("OBSERVE:Task_CheckRoom", elements(second.caseId).last())
        step("pms_checked_out", "room")
        val terminal = elements(second.caseId)
        inspect(second, "processing_overdue", null, "worker")
        assertEquals(terminal, elements(second.caseId))
        assertFollowsDefinitions()
    }

    @Test fun `a cancelled checkout is aborted where it waits and a new checkout of the room is a new case`() {
        val first = open(true, "room", trigger = "reception").single()
        step("cancelled", "room", bookingRooms = 1)
        assertEquals("PI_ABORT:Gateway_WaitFirstAssignment", elements(first.caseId).last())
        // The completed inspection the new checkout reuses is drawn as inspected before.
        val second = open(true, "room", trigger = "reception").single()
        assertNotEquals(first.caseId, second.caseId)
        step("inspected_before", "room", completed = setOf("room"))
        assertEquals("START:Task_SummarizeCharges", elements(second.caseId).last())
        step("room_request_cancelled", "room")
        assertEquals("PI_ABORT:Task_SummarizeCharges", elements(second.caseId).last())
        assertEquals(
            listOf("checkout_cancelled", "room_request_cancelled"),
            jdbc.queryForList(
                "select attributes->>'reason' from diflow_outbox where lifecycle='PI_ABORT' order by occurred_at",
                String::class.java,
            ),
        )
        // Q6: the property PMS checking a stay out aborts its open case and never opens one.
        val third = open(true, "room", trigger = "guest").single()
        assertEquals(emptyList<CheckoutCaseResult>(), step("pms_checked_out", "never-opened"))
        step("pms_checked_out", "room")
        assertEquals("PI_ABORT:Gateway_WaitFirstAssignment", elements(third.caseId).last())
        assertEquals(3, cases("Process_Checkout").size)
        assertEquals(3, jdbc.queryForObject("select count(*) from process_case_subjects where closed_at is not null", Int::class.java))
        assertFollowsDefinitions()
    }

    @Test fun `nothing is captured while the processes are inactive, nor when the business transaction rolls back`() {
        jdbc.update("update bpmn_processes set is_active=false where id in ('Process_CheckIn','Process_Checkout')")
        checkedIn("typed", emptyList())
        assertEquals(emptyList<CheckoutCaseResult>(), open(true, "room", trigger = "guest"))
        assertEquals(emptyList<CheckoutCaseResult>(), step("room_checked_out", "room"))
        assertEquals(0, jdbc.queryForObject("select count(*) from diflow_outbox", Int::class.java))
        activeVersions()

        assertThrows(IllegalStateException::class.java) {
            work.execute {
                open(true, "room", trigger = "guest")
                checkedIn("typed", emptyList())
                error("The booking step failed")
            }
        }
        assertEquals(0, jdbc.queryForObject("select count(*) from diflow_outbox", Int::class.java))
        assertEquals(0, jdbc.queryForObject("select count(*) from process_case_subjects", Int::class.java))
    }

    @Test fun `a room has one open checkout case and a refused step records nothing`() {
        val case = open(true, "room", trigger = "guest").single()
        assertThrows(DataIntegrityViolationException::class.java) {
            subjects.open(ProcessCaseSubject("Process_Checkout", "room", "other-case", 1, "hotel", at))
        }
        // An unknown step or trigger is refused.
        val failure = { block: () -> Unit -> assertThrows(AnalyticOperationException::class.java) { block() }.kind }
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { step("opened", "other", trigger = "desk") },
        )
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure { step("paid", "room") })
        // An inspection names a case only: one never recorded as a checkout case has nothing to draw it on.
        inspect(case.copy(caseId = "never-recorded"), "claimed", "x")
        assertEquals(emptyList<String>(), elements("never-recorded"))
        assertEquals(1, cases("Process_Checkout").size)
        assertEquals(1, jdbc.queryForObject("select count(*) from process_case_subjects", Int::class.java))
        // A task step the checkout does not draw records nothing.
        val recorded = elements(case.caseId)
        inspect(case, "withdrawn", "clerk")
        assertEquals(recorded, elements(case.caseId))
    }

    /** Check-in at version 2 (version 1 kept) and checkout at version 1, which this class draws; one active version per process. */
    private fun activeVersions() {
        jdbc.update("update bpmn_processes set is_active = false where id in ('Process_CheckIn', 'Process_Checkout')")
        jdbc.update(
            "update bpmn_processes set is_active = true where (id = 'Process_CheckIn' and version = 2) or (id = 'Process_Checkout' and version = 1)",
        )
    }
}
