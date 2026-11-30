package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.BookingAnalyticSubjectAdapter
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseClientStepRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseSubjectRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.command.AbandonGuestCheckoutAttemptCommand
import com.diid.stayflow.analytic.application.command.CheckoutRoomInput
import com.diid.stayflow.analytic.application.command.OpenProcessCaseCommand
import com.diid.stayflow.analytic.application.command.RecordCheckoutProgressCommand
import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.CheckoutMoneyMoved
import com.diid.stayflow.analytic.application.result.AbandonedGuestCheckoutAttemptResult
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.CheckoutProgressResult
import com.diid.stayflow.analytic.application.service.AbandonGuestCheckoutAttemptService
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.CheckoutStepPreparation
import com.diid.stayflow.analytic.application.service.OpenProcessCaseService
import com.diid.stayflow.analytic.application.service.ProcessCaseAccess
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.RecordCheckoutProgressService
import com.diid.stayflow.analytic.application.service.RecordProcessStepService
import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcProcessSubjectReader
import com.diid.stayflow.booking.application.service.ReadProcessSubjectService
import com.diid.stayflow.guest.GuestFixtures
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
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
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.BrokenBarrierException
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * The checkout case as the desk, the guest and the business draw it together, on the seeded definitions: which opener a
 * checkout has, the steps each screen reports at the moment it shows them, the facts that complete them, and a running
 * version 1 case that keeps its old drawing.
 */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class CheckoutStepsPostgresTest {
    private val t0 = Instant.parse("2026-11-07T08:00:00Z")
    private var now = t0

    /** The money the folio took, as billing reads it: the payments from a moment on. */
    private val payments = mutableListOf<Pair<Instant, Long>>()
    private val clock =
        object : Clock() {
            override fun instant(): Instant = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }
    private val guest = AnalyticActor("GUEST", STAY, "hotel")
    private val desk = AnalyticActor("STAFF", "receptionist", "hotel")
    private lateinit var jdbc: JdbcTemplate
    private lateinit var openAs: (AnalyticActor) -> OpenProcessCaseService
    private lateinit var stepAs: (AnalyticActor) -> RecordProcessStepService
    private lateinit var abandonAs: (AnalyticActor) -> AbandonGuestCheckoutAttemptService
    private lateinit var checkout: RecordCheckoutProgressService
    private val seqs = mutableMapOf<String, Long>()
    private lateinit var racing: RacingSubjects

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val schema = "analytic_checkout_steps_test"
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
        jdbc.execute("truncate diflow_outbox,process_case_client_steps,process_case_subjects,accommodations,accommodation_owner cascade")
        now = t0
        payments.clear()
        seqs.clear()
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                "values('owner',?,?,'Owner',true,now(),now())",
            "checkout-steps@example.test",
            LoginIdentityFixture.forEmail(jdbc, "checkout-steps@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','CS','hotel','active','EXTERNAL',now(),now())",
        )
        GuestFixtures.insert(jdbc, "booker", "hotel", "G-BOOKER", "Booker")
        jdbc.update(
            "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                "created_by_actor_type,created_by_actor_id,created_at,updated_at) values ('$BOOKING','hotel','BK1','booker'," +
                "'DIRECT','CONFIRMED',now(),now()+interval '1 day','OWNER','owner',now(),now())",
        )
        jdbc.update(
            "insert into reservations(stay_kind,id,accommodation_id,booking_id,expires_at,status) " +
                "values ('BOOKING','$STAY','hotel','$BOOKING',now()+interval '1 day','PENDING')",
        )
        val work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        val events = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        val recorder = ProcessEventRecorder(events, {}, clock, "stayflow", "0.1")
        val processes = JdbcBpmnProcessRepository(jdbc)
        val graphs = ProcessGraphs(processes, DomProcessGraphReader())
        val subjects = RacingSubjects(JdbcProcessCaseSubjectRepository(jdbc)).also { racing = it }
        val folio = checkoutPaymentsOf { since -> movedSince(since) }
        val access = ProcessCaseAccess({ _, _, _ -> }, { Instant.parse("2026-11-30T00:00:00Z") }, clock)
        val subscription =
            object : AnalyticSubscription {
                override fun requireAssigned(accommodationId: String) = Unit

                override fun includes(
                    accommodationId: String,
                    permission: String,
                ) = true
            }
        val reader = BookingAnalyticSubjectAdapter(ReadProcessSubjectService(JdbcProcessSubjectReader(jdbc)))
        openAs = { who ->
            OpenProcessCaseService(
                work,
                { who },
                access,
                subscription,
                reader,
                processes,
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
                subjects,
            )
        }
        stepAs = { who ->
            RecordProcessStepService(
                work,
                { who },
                access,
                subscription,
                events,
                JdbcProcessCaseClientStepRepository(jdbc),
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
                listOf(CheckoutStepPreparation(folio)),
            )
        }
        abandonAs = { who ->
            AbandonGuestCheckoutAttemptService(
                work,
                { who },
                access,
                subscription,
                events,
                graphs,
                recorder,
                subjects,
                AnalyticBoundary(),
                clock,
            )
        }
        checkout = RecordCheckoutProgressService(work, processes, subjects, folio, recorder, AnalyticBoundary(), graphs)
        active(2)
    }

    /** The version new checkout cases open on; one row per process may be active, so the others go inactive first. */
    private fun active(version: Int) {
        jdbc.update("update bpmn_processes set is_active = false where id = 'Process_Checkout'")
        jdbc.update("update bpmn_processes set is_active = true where id = 'Process_Checkout' and version = ?", version)
    }

    /** Forgets the cases a test drew, keeping the hotel and the booking. */
    private fun reset() {
        jdbc.execute("truncate diflow_outbox,process_case_client_steps,process_case_subjects cascade")
        seqs.clear()
        now = t0
        payments.clear()
    }

    private fun at(seconds: Long): Instant = t0.plusSeconds(seconds)

    /** The folio took [amount] at second [seconds]. */
    private fun pay(
        seconds: Long,
        amount: Long,
    ) {
        payments += at(seconds) to amount
    }

    private fun movedSince(since: Instant): CheckoutMoneyMoved {
        val taken = payments.filter { !it.first.isBefore(since) }
        return CheckoutMoneyMoved(taken.sumOf { it.second }, 0, 0, taken.maxOfOrNull { it.first }, taken.minOfOrNull { it.first })
    }

    private fun open(who: AnalyticActor) = openAs(who).execute(OpenProcessCaseCommand("hotel", PROCESS, "BOOKING_ROOM", STAY))

    /** A screen's step, at second [seconds] by the server's clock. */
    private fun screen(
        who: AnalyticActor,
        caseId: String,
        element: String,
        lifecycle: String,
        seconds: Long,
        next: String? = null,
    ) {
        now = at(seconds)
        val seq = seqs.merge("${who.type}:$caseId", 1L, Long::plus)!! - 1
        stepAs(who).execute(RecordProcessStepCommand("hotel", PROCESS, caseId, element, lifecycle, next, seq, null))
    }

    /** A fact StayFlow's business records, at second [seconds]. */
    private fun fact(
        step: String,
        seconds: Long,
        trigger: String? = null,
        balance: Long? = null,
        invoicePrintedAt: Instant? = null,
        completed: Boolean = false,
    ): CheckoutProgressResult {
        now = at(seconds)
        return checkout.execute(
            RecordCheckoutProgressCommand(
                "hotel",
                BOOKING,
                step,
                listOf(CheckoutRoomInput(STAY, "room-1", completed)),
                "receptionist",
                at(seconds),
                trigger = trigger,
                balance = balance,
                invoicePrintedAt = invoicePrintedAt,
                lines = 1,
                extrasTotal = 100_000,
                lateSurcharge = 0,
            ),
        )
    }

    /** The guest's screen drops its attempt at second [seconds] by the server's clock; [elapsedMs] when the report waited in a queue. */
    private fun abandon(
        who: AnalyticActor,
        caseId: String,
        seconds: Long,
        elapsedMs: Long? = null,
    ): AbandonedGuestCheckoutAttemptResult {
        now = at(seconds)
        return abandonAs(who).execute(AbandonGuestCheckoutAttemptCommand("hotel", PROCESS, caseId, "guest_cancelled", elapsedMs))
    }

    /** How the case ended, if it was aborted: `element@second:reason`. */
    private fun aborts(caseId: String): List<String> =
        jdbc
            .queryForList(
                "select element_id || '@' || extract(epoch from occurred_at - ?::timestamptz)::bigint || ':' || (attributes->>'reason') " +
                    "from diflow_outbox where case_id=? and lifecycle='PI_ABORT' order by sequence",
                String::class.java,
                java.sql.Timestamp.from(t0),
                caseId,
            ).map { it!! }

    private fun openCases(): Int =
        jdbc.queryForObject(
            "select count(*) from process_case_subjects where subject_id=? and closed_at is null",
            Int::class.java,
            STAY,
        )!!

    private fun history(caseId: String): List<String> =
        jdbc
            .queryForList(
                "select lifecycle || ':' || element_id || '@' || extract(epoch from occurred_at - ?::timestamptz)::bigint " +
                    "from diflow_outbox where case_id=? order by sequence",
                String::class.java,
                java.sql.Timestamp.from(t0),
                caseId,
            ).map { it!! }

    private fun moments(
        caseId: String,
        element: String,
        lifecycle: String,
    ): List<Long> =
        history(caseId)
            .filter { it.startsWith("$lifecycle:$element@") }
            .map { it.substringAfterLast('@').toLong() }

    private fun cases(): List<String> =
        jdbc.queryForList("select distinct case_id from diflow_outbox where process_id='Process_Checkout'", String::class.java).map { it!! }

    @Test fun `the guest opens the request when confirming, the server completes it, and the desk reuses that very case`() {
        val opened = open(guest)
        assertTrue(opened.created)
        assertEquals(2, opened.version)
        screen(guest, opened.caseId, "Task_GuestRequestPWA", "START", 5)
        // "Hủy" sends nothing; the confirmed request is the fact.
        fact("opened", 30, trigger = "guest")

        val deskOpening = open(desk)
        assertFalse(deskOpening.created)
        assertEquals(opened.caseId, deskOpening.caseId)
        assertEquals(listOf(5L), moments(opened.caseId, "Task_GuestRequestPWA", "START"))
        assertEquals(listOf(30L), moments(opened.caseId, "Task_GuestRequestPWA", "COMPLETE"))
        assertEquals(emptyList<Long>(), moments(opened.caseId, "Task_ReceptionInitiate", "START"))
        assertEquals(listOf(opened.caseId), cases())
    }

    @Test fun `a guest who drops the confirmation ends the attempt there, and the desk later starts a case of its own`() {
        val attempt = open(guest).caseId
        screen(guest, attempt, "Task_GuestRequestPWA", "START", 5)
        val dropped = abandon(guest, attempt, 10)

        assertTrue(dropped.abandoned)
        assertEquals(listOf("Task_GuestRequestPWA@10:guest_cancelled"), aborts(attempt))
        assertEquals(0, openCases())
        // Said again, or late: the case is settled and nothing more is recorded.
        val before = history(attempt)
        assertFalse(abandon(guest, attempt, 11).abandoned)
        assertEquals(before, history(attempt))

        // 4 hours later the desk checks the room out: a new, normal case that starts when the desk starts it.
        now = at(4 * 3600)
        val deskCase = open(desk)
        assertTrue(deskCase.created)
        assertNotEquals(attempt, deskCase.caseId)
        assertEquals(listOf(4 * 3600L), moments(deskCase.caseId, "Start_CheckoutRequest", "COMPLETE"))
        screen(desk, deskCase.caseId, "Task_ReceptionInitiate", "START", 4 * 3600 + 4)
        assertEquals(listOf(4 * 3600 + 4L), moments(deskCase.caseId, "Task_ReceptionInitiate", "START"))
        assertEquals(emptyList<String>(), aborts(deskCase.caseId))
        assertEquals(listOf("Task_GuestRequestPWA@10:guest_cancelled"), aborts(attempt))
        assertEquals(1, openCases())
    }

    @Test fun `a report of the dismissal that waited in the screen's queue takes the moment the guest dismissed`() {
        val attempt = open(guest).caseId
        screen(guest, attempt, "Task_GuestRequestPWA", "START", 5)
        assertTrue(abandon(guest, attempt, 600, elapsedMs = 20_000).abandoned)
        assertEquals(listOf("Task_GuestRequestPWA@20:guest_cancelled"), aborts(attempt))
    }

    @Test fun `an attempt the guest never confirmed nor dropped is ended by the desk opening, at the moment it opens`() {
        val attempt = open(guest).caseId
        screen(guest, attempt, "Task_GuestRequestPWA", "START", 5)

        now = at(4 * 3600)
        val deskCase = open(desk)

        assertTrue(deskCase.created)
        assertNotEquals(attempt, deskCase.caseId)
        assertEquals(listOf("Task_GuestRequestPWA@${4 * 3600}:guest_unconfirmed"), aborts(attempt))
        assertEquals(listOf(4 * 3600L), moments(deskCase.caseId, "Start_CheckoutRequest", "COMPLETE"))
        assertEquals(1, openCases())
        // The guest's late dismissal finds the attempt settled.
        assertFalse(abandon(guest, attempt, 4 * 3600 + 30).abandoned)
    }

    @Test fun `the business opening the room for the desk ends an unconfirmed attempt the same way, and opens its own case`() {
        val attempt = open(guest).caseId
        screen(guest, attempt, "Task_GuestRequestPWA", "START", 5)

        val deskCase = fact("opened", 4 * 3600, trigger = "reception").cases.single().caseId

        assertNotEquals(attempt, deskCase)
        assertEquals(listOf("Task_GuestRequestPWA@${4 * 3600}:guest_unconfirmed"), aborts(attempt))
        assertEquals(listOf(4 * 3600L), moments(deskCase, "Start_CheckoutRequest", "COMPLETE"))
        assertEquals(1, openCases())
    }

    @Test fun `a request the guest confirmed is no unconfirmed attempt, so dropping it later does nothing and the desk keeps its case`() {
        val request = open(guest).caseId
        screen(guest, request, "Task_GuestRequestPWA", "START", 5)
        fact("opened", 30, trigger = "guest")

        assertFalse(abandon(guest, request, 40).abandoned)
        now = at(3600)
        val deskOpening = open(desk)
        assertFalse(deskOpening.created)
        assertEquals(request, deskOpening.caseId)
        assertEquals(emptyList<String>(), aborts(request))
    }

    @Test fun `the guest's confirmation continues the attempt it began, and never ends it as an unconfirmed one`() {
        val attempt = open(guest).caseId
        screen(guest, attempt, "Task_GuestRequestPWA", "START", 5)

        val confirmed = fact("opened", 30, trigger = "guest").cases.single().caseId

        assertEquals(attempt, confirmed)
        assertEquals(emptyList<String>(), aborts(attempt))
        assertEquals(listOf(30L), moments(attempt, "Task_GuestRequestPWA", "COMPLETE"))
    }

    @Test fun `a guest who dropped the confirmation and asks again starts a fresh attempt that confirms`() {
        val first = open(guest).caseId
        screen(guest, first, "Task_GuestRequestPWA", "START", 5)
        abandon(guest, first, 10)

        now = at(20)
        val second = open(guest)
        assertTrue(second.created)
        assertNotEquals(first, second.caseId)
        screen(guest, second.caseId, "Task_GuestRequestPWA", "START", 25)
        assertEquals(second.caseId, fact("opened", 30, trigger = "guest").cases.single().caseId)

        assertEquals(listOf(30L), moments(second.caseId, "Task_GuestRequestPWA", "COMPLETE"))
        assertEquals(listOf("Task_GuestRequestPWA@10:guest_cancelled"), aborts(first))
        assertEquals(emptyList<String>(), aborts(second.caseId))
        now = at(3600)
        assertEquals(second.caseId, open(desk).caseId)
    }

    @Test fun `only the guest who began the attempt may drop it, and only from the guest's own lane of a version 2 case`() {
        val attempt = open(guest).caseId
        screen(guest, attempt, "Task_GuestRequestPWA", "START", 5)

        val stranger = AnalyticActor("GUEST", "stay-of-someone-else", "hotel")
        val byStaff = runCatching { abandon(desk, attempt, 10) }.exceptionOrNull() as? AnalyticOperationException
        val byStranger = runCatching { abandon(stranger, attempt, 10) }.exceptionOrNull() as? AnalyticOperationException
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, byStaff?.kind)
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, byStranger?.kind)
        assertEquals(emptyList<String>(), aborts(attempt))
        assertEquals(1, openCases())
    }

    @Test fun `a case the desk has gone on with is no attempt to drop, and one the desk opened is not the guest's`() {
        val request = open(guest).caseId
        screen(guest, request, "Task_GuestRequestPWA", "START", 5)
        fact("opened", 30, trigger = "guest")
        fact("inspection_skipped", 40, trigger = "reception")
        val before = history(request)
        assertFalse(abandon(guest, request, 50).abandoned)
        assertEquals(before, history(request))

        reset()
        val deskCase = open(desk).caseId
        screen(desk, deskCase, "Task_ReceptionInitiate", "START", 4)
        val refused = runCatching { abandon(guest, deskCase, 10) }.exceptionOrNull() as? AnalyticOperationException
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, refused?.kind)
        assertEquals(emptyList<String>(), aborts(deskCase))
    }

    @Test fun `the desk opens the last room in house as the booking and any other room as the room alone`() {
        // Last room in house (the settle path): the dialog begins ReceptionInitiate and the choice completes it.
        val last = open(desk)
        screen(desk, last.caseId, "Task_ReceptionInitiate", "START", 4)
        fact("inspection_skipped", 20, trigger = "reception")
        assertEquals(listOf(4L), moments(last.caseId, "Task_ReceptionInitiate", "START"))
        assertEquals(listOf(20L), moments(last.caseId, "Task_ReceptionInitiate", "COMPLETE"))
        assertEquals(emptyList<Long>(), moments(last.caseId, "Task_ReceptionCheckOutRoom", "COMPLETE"))
        assertEquals(listOf(20L), moments(last.caseId, "Task_SummarizeCharges", "SCHEDULE"))

        // Any other room: its own element, with or without the screen having begun it.
        for (screened in listOf(true, false)) {
            reset()
            val room = open(desk)
            if (screened) screen(desk, room.caseId, "Task_ReceptionCheckOutRoom", "START", 6)
            fact("inspection_skipped", 25, trigger = "room")
            assertEquals(listOf(25L), moments(room.caseId, "Task_ReceptionCheckOutRoom", "COMPLETE"), "screened=$screened")
            assertEquals(emptyList<Long>(), moments(room.caseId, "Task_ReceptionInitiate", "COMPLETE"), "screened=$screened")
        }
    }

    @Test fun `every desk step is drawn at the moment its screen or its fact says, and the key tick is not the finalize`() {
        val case = open(desk).caseId
        screen(desk, case, "Task_ReceptionInitiate", "START", 4)
        fact("inspection_skipped", 20, trigger = "reception")
        screen(desk, case, "Task_SummarizeCharges", "START", 30)
        fact("charges_recorded", 60, trigger = "reception")
        screen(desk, case, "Task_PrintInvoiceConfirm", "START", 70)
        pay(90, 150_000)
        fact("invoice_printed", 100, invoicePrintedAt = at(100))
        // The key tick: the screen reports the key returned and the finalize begun, at the same moment.
        screen(desk, case, "Task_ReturnKey", "START", 120)
        screen(desk, case, "Task_ReturnKey", "COMPLETE", 120)
        screen(desk, case, "Task_FinalizeCheckout", "START", 120)
        fact("key_returned", 121, balance = 0)
        fact("finalized", 150, balance = 0)

        assertEquals(listOf(20L), moments(case, "Task_SummarizeCharges", "SCHEDULE"))
        assertEquals(listOf(30L), moments(case, "Task_SummarizeCharges", "START"))
        assertEquals(listOf(60L), moments(case, "Task_SummarizeCharges", "COMPLETE"))
        assertEquals(listOf(60L), moments(case, "Task_PrintInvoiceConfirm", "SCHEDULE"))
        assertEquals(listOf(70L), moments(case, "Task_PrintInvoiceConfirm", "START"))
        // The payment came before the print: it completes the invoice step, and the print after it draws nothing.
        assertEquals(listOf(90L), moments(case, "Task_PrintInvoiceConfirm", "COMPLETE"))
        assertEquals(listOf(120L), moments(case, "Task_ReturnKey", "START"))
        assertEquals(listOf(120L), moments(case, "Task_ReturnKey", "COMPLETE"))
        // The later key-returned fact redraws nothing; the finalize starts at the tick and completes at "Hoàn tất".
        assertEquals(1, history(case).count { it.startsWith("COMPLETE:Task_ReturnKey@") })
        assertEquals(listOf(120L), moments(case, "Task_FinalizeCheckout", "START"))
        assertEquals(listOf(150L), moments(case, "Task_FinalizeCheckout", "COMPLETE"))
        assertEquals("COMPLETE:End_Checkout@150", history(case).last())
    }

    @Test fun `an invoice printed before any payment completes at the print, the first payment alone completes it otherwise`() {
        // Printed first: the print is the moment, the payment after it draws nothing more on the invoice step.
        var case = open(desk).caseId
        fact("inspection_skipped", 20, trigger = "reception")
        screen(desk, case, "Task_SummarizeCharges", "START", 30)
        fact("charges_recorded", 60)
        screen(desk, case, "Task_PrintInvoiceConfirm", "START", 70)
        fact("invoice_printed", 80, invoicePrintedAt = at(80))
        assertEquals(listOf(80L), moments(case, "Task_PrintInvoiceConfirm", "COMPLETE"))
        pay(95, 150_000)
        fact("finalized", 140, balance = 0)
        assertEquals(listOf(80L), moments(case, "Task_PrintInvoiceConfirm", "COMPLETE"))
        assertEquals(listOf(95L), moments(case, "Task_CollectPayment", "COMPLETE"))

        // Never printed: the first payment since the charges were sent is the moment.
        reset()
        payments.clear()
        case = open(desk).caseId
        fact("inspection_skipped", 20, trigger = "reception")
        fact("charges_recorded", 60)
        pay(100, 100_000)
        pay(110, 50_000)
        fact("finalized", 140, balance = 0)
        assertEquals(listOf(100L), moments(case, "Task_PrintInvoiceConfirm", "COMPLETE"))

        // Never printed and nothing owed: the tick on the key hands the invoice step over.
        reset()
        payments.clear()
        case = open(desk).caseId
        fact("inspection_skipped", 20, trigger = "reception")
        fact("charges_recorded", 60)
        screen(desk, case, "Task_PrintInvoiceConfirm", "START", 70)
        screen(desk, case, "Task_ReturnKey", "START", 130)
        assertEquals(listOf(130L), moments(case, "Task_PrintInvoiceConfirm", "COMPLETE"))
        assertEquals(emptyList<Long>(), moments(case, "Task_CollectPayment", "START"))
    }

    @Test fun `going back from payment aborts the invoice step into a new charges summary`() {
        val case = open(desk).caseId
        fact("inspection_skipped", 20, trigger = "reception")
        screen(desk, case, "Task_SummarizeCharges", "START", 30)
        fact("charges_recorded", 60)
        screen(desk, case, "Task_PrintInvoiceConfirm", "START", 70)
        screen(desk, case, "Task_PrintInvoiceConfirm", "ATE_ABORT", 80, next = "Task_SummarizeCharges")
        screen(desk, case, "Task_SummarizeCharges", "START", 81)
        fact("charges_recorded", 120)

        assertEquals(listOf(80L), moments(case, "Task_PrintInvoiceConfirm", "ATE_ABORT"))
        assertEquals(listOf(30L, 81L), moments(case, "Task_SummarizeCharges", "START"))
        assertEquals(listOf(60L, 120L), moments(case, "Task_SummarizeCharges", "COMPLETE"))
        assertEquals(listOf(60L, 120L), moments(case, "Task_PrintInvoiceConfirm", "SCHEDULE"))
    }

    @Test fun `reopening on payment after a back accepts the charges as they stand and the checkout still finalizes`() {
        // The charges summary was started again after the back, or only scheduled: both reopen on payment the same way.
        for (summaryStarted in listOf(true, false)) {
            reset()
            val case = open(desk).caseId
            fact("inspection_skipped", 20, trigger = "reception")
            screen(desk, case, "Task_SummarizeCharges", "START", 30)
            fact("charges_recorded", 60)
            screen(desk, case, "Task_PrintInvoiceConfirm", "START", 70)
            screen(desk, case, "Task_PrintInvoiceConfirm", "ATE_ABORT", 80, next = "Task_SummarizeCharges")
            if (summaryStarted) screen(desk, case, "Task_SummarizeCharges", "START", 81)
            // The desk closes without sending the charges again; the dialog reopens on payment, the charges being recorded.
            screen(desk, case, "Task_PrintInvoiceConfirm", "START", 200)
            pay(210, 150_000)
            screen(desk, case, "Task_ReturnKey", "START", 220)
            screen(desk, case, "Task_ReturnKey", "COMPLETE", 220)
            screen(desk, case, "Task_FinalizeCheckout", "START", 220)
            fact("key_returned", 221, balance = 0)
            fact("finalized", 250, balance = 0)

            val label = "summaryStarted=$summaryStarted"
            // The payment step shown again is the moment the desk accepted the charges as they stand.
            assertEquals(listOf(60L, 200L), moments(case, "Task_SummarizeCharges", "COMPLETE"), label)
            assertEquals(
                if (summaryStarted) listOf(30L, 81L) else listOf(30L, 200L),
                moments(case, "Task_SummarizeCharges", "START"),
                label,
            )
            assertEquals(listOf(70L, 200L), moments(case, "Task_PrintInvoiceConfirm", "START"), label)
            assertEquals("COMPLETE:End_Checkout@250", history(case).last(), label)
            assertEquals(
                0,
                jdbc.queryForObject(
                    "select count(*) from diflow_outbox where case_id=? and attributes->>'reason'='out_of_sync'",
                    Int::class.java,
                    case,
                ),
                label,
            )
        }
    }

    @Test fun `the charges are not accepted by a payment step shown before they were ever sent`() {
        val case = open(desk).caseId
        fact("inspection_skipped", 20, trigger = "reception")
        val before = history(case).size
        val refused = runCatching { screen(desk, case, "Task_PrintInvoiceConfirm", "START", 30) }.exceptionOrNull()
        assertTrue(refused != null, "the payment step cannot be shown before any charges were sent")
        assertEquals(before, history(case).size)
    }

    @Test fun `a payment taken before a back loop still settles the invoice step the charges sent again`() {
        val case = open(desk).caseId
        fact("inspection_skipped", 20, trigger = "reception")
        screen(desk, case, "Task_SummarizeCharges", "START", 30)
        fact("charges_recorded", 60)
        screen(desk, case, "Task_PrintInvoiceConfirm", "START", 70)
        pay(80, 150_000)
        screen(desk, case, "Task_PrintInvoiceConfirm", "ATE_ABORT", 90, next = "Task_SummarizeCharges")
        screen(desk, case, "Task_SummarizeCharges", "START", 91)
        fact("charges_recorded", 120)
        screen(desk, case, "Task_PrintInvoiceConfirm", "START", 130)
        screen(desk, case, "Task_ReturnKey", "START", 140)

        // The first payment since the charges were first sent is the invoice step's: the second send does not hide it.
        assertEquals(listOf(130L), moments(case, "Task_PrintInvoiceConfirm", "COMPLETE"))
        assertEquals(listOf(130L), moments(case, "Task_CollectPayment", "START"))
        assertEquals(
            150_000,
            jdbc.queryForObject(
                "select (attributes->>'collected')::bigint from diflow_outbox where case_id=? and element_id='Task_PrintInvoiceConfirm' and lifecycle='COMPLETE'",
                Long::class.java,
                case,
            ),
        )
    }

    @Test fun `two openers of the same room at once end up on one case`() {
        // Both are made to have looked and found no case before either writes one.
        racing.meet = CyclicBarrier(2)
        val results = race({ open(desk) }, { open(desk) })

        assertEquals(1, results.map { it.caseId }.toSet().size)
        assertEquals(listOf(false, true), results.map { it.created }.sorted())
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(*) from process_case_subjects where subject_id=? and closed_at is null",
                Int::class.java,
                STAY,
            ),
        )
    }

    @Test fun `the desk opening a room while the business opens its checkout at once ends up on one case`() {
        racing.meet = CyclicBarrier(2)
        val results = race({ open(desk).caseId }, { fact("opened", 10, trigger = "reception").cases.single().caseId })

        assertEquals(1, results.toSet().size)
        assertEquals(
            1,
            jdbc.queryForObject(
                "select count(*) from process_case_subjects where subject_id=? and closed_at is null",
                Int::class.java,
                STAY,
            ),
        )
        assertEquals(listOf(results.first()), cases())
    }

    /** Runs both at once and gives their results; either failing fails the test. */
    private fun <T> race(
        first: () -> T,
        second: () -> T,
    ): List<T> {
        val pool = Executors.newFixedThreadPool(2)
        try {
            return listOf(pool.submit(first), pool.submit(second)).map { it.get(60, TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }
    }

    @Test fun `a desk step the case is not at yet is refused and records nothing, while a repeated step is a no-op`() {
        val case = open(desk).caseId
        val before = history(case).size
        val refused =
            runCatching { screen(desk, case, "Task_PrintInvoiceConfirm", "START", 10) }.exceptionOrNull()
        assertTrue(refused != null, "a start of a step that is not scheduled must be refused")
        assertEquals(before, history(case).size)
    }

    @Test fun `a case that began on version 1 keeps drawing the old way while version 2 is the active one`() {
        active(1)
        val old = fact("opened", 10, trigger = "reception").cases.single().caseId
        active(2)
        // A screen reports no step of a case StayFlow draws whole: the step is refused and records nothing.
        val drawn = history(old)
        val refused = assertThrows(AnalyticOperationException::class.java) { screen(desk, old, "Task_ReceptionInitiate", "START", 12) }
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, refused.kind)
        assertEquals(drawn, history(old))
        fact("inspection_skipped", 20)
        fact("charges_recorded", 60)
        pay(80, 150_000)
        fact("finalized", 140, balance = 0)

        val path = history(old).map { it.substringBefore('@') }
        assertEquals("COMPLETE:End_Checkout", path.last())
        assertTrue("COMPLETE:Task_ReceptionInitiate" in path)
        // Version 1 draws a stretch at one instant: the charges summary ends as the invoice step starts.
        assertEquals(moments(old, "Task_SummarizeCharges", "COMPLETE"), moments(old, "Task_PrintInvoiceConfirm", "START"))
        assertEquals(1, jdbc.queryForObject("select distinct process_version from diflow_outbox where case_id=?", Int::class.java, old))
        // The next checkout of the room opens on the active version 2.
        val fresh = open(desk)
        assertNotEquals(old, fresh.caseId)
        assertEquals(2, fresh.version)
    }

    @Test fun `a checkout reusing an inspection done before goes straight to the charges summary and ends at the end`() {
        val case = open(desk).caseId
        screen(desk, case, "Task_ReceptionCheckOutRoom", "START", 5)
        fact("inspected_before", 10, trigger = "room", completed = true)
        fact("room_checked_out", 30, completed = true)

        val path = history(case).map { it.substringBefore('@') }
        assertEquals("COMPLETE:End_Checkout", path.last())
        assertEquals(1, path.count { it == "SCHEDULE:Task_SummarizeCharges" })
        assertFalse(path.any { it.endsWith("Task_CollectPayment") })
    }

    private companion object {
        const val PROCESS = "Process_Checkout"
        const val BOOKING = "booking-1"
        const val STAY = "stay-1"
    }
}

/**
 * The subjects store as two openers at once meet it: with [meet] set, whoever finds no case waits for the other to find
 * none too (for a bounded time, so an opener held back by the store's lock does not wait for ever).
 */
private class RacingSubjects(
    private val store: ProcessCaseSubjectRepository,
) : ProcessCaseSubjectRepository by store {
    @Volatile var meet: CyclicBarrier? = null

    override fun findOpen(
        accommodationId: String,
        processId: String,
        subjectId: String,
    ): ProcessCaseSubject? =
        store.findOpen(accommodationId, processId, subjectId).also { found ->
            if (found == null) {
                try {
                    meet?.await(2, TimeUnit.SECONDS)
                } catch (late: TimeoutException) {
                    // The other opener never got to look: it is held back by the store.
                } catch (broken: BrokenBarrierException) {
                    // The other opener gave up waiting.
                }
            }
        }
}

/** Billing's read as a function of the moment the movements are counted from. */
private fun checkoutPaymentsOf(read: (Instant) -> CheckoutMoneyMoved) =
    com.diid.stayflow.analytic.application.port.outbound
        .CheckoutPayments { _, _, since, _ -> read(since) }
