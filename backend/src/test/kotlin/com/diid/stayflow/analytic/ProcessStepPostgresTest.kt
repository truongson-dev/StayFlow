package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.adapter.outbound.crosscontext.BookingAnalyticSubjectAdapter
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseClientStepRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessCaseSubjectRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.command.OpenProcessCaseCommand
import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.OpenProcessCaseService
import com.diid.stayflow.analytic.application.service.ProcessCaseAccess
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.RecordProcessStepService
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcProcessSubjectReader
import com.diid.stayflow.booking.application.service.ReadProcessSubjectService
import com.diid.stayflow.guest.GuestFixtures
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Steps a screen reports, against the seeded check-in definition: one case lock, one number applied once. */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class ProcessStepPostgresTest {
    private val clock = Clock.fixed(Instant.parse("2026-09-26T03:00:00Z"), ZoneOffset.UTC)
    private lateinit var jdbc: JdbcTemplate
    private lateinit var open: OpenProcessCaseService
    private lateinit var openAs: (AnalyticActor) -> OpenProcessCaseService
    private lateinit var step: RecordProcessStepService

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val schema = "analytic_steps_test"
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
        jdbc.execute("truncate diflow_outbox,process_case_client_steps,accommodations,accommodation_owner cascade")
        // One active row per process (a unique index checks row by row), so the newer versions go inactive first.
        jdbc.update("update bpmn_processes set is_active = false where version <> 1")
        jdbc.update("update bpmn_processes set is_active = true where version = 1")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "steps@example.test",
            LoginIdentityFixture.forEmail(jdbc, "steps@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','ST','hotel','active','EXTERNAL',now(),now())",
        )
        val work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        val events = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        val recorder = ProcessEventRecorder(events, {}, clock, "stayflow", "0.1")
        val processes = JdbcBpmnProcessRepository(jdbc)
        val graphs = ProcessGraphs(processes, DomProcessGraphReader())
        listOf("hotel" to "booking-1", "other" to "booking-x").forEach { (hotel, booking) ->
            if (hotel != "hotel") {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values(?,'owner','Other','OT','hotel','active','EXTERNAL',now(),now())",
                    hotel,
                )
            }
            GuestFixtures.insert(jdbc, "booker-of-$booking", hotel, "G-${booking.uppercase()}", "Booker")
            jdbc.update(
                "insert into bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at," +
                    "created_by_actor_type,created_by_actor_id,created_at,updated_at) values (?,?,?,?,'DIRECT','CONFIRMED',now()," +
                    "now()+interval '1 day','OWNER','owner',now(),now())",
                booking,
                hotel,
                booking.uppercase(),
                "booker-of-$booking",
            )
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,booking_id,expires_at,status) " +
                    "values ('BOOKING',?,?,?,now()+interval '1 day','PENDING')",
                "stay-of-$booking",
                hotel,
                booking,
            )
        }
        val subjects = BookingAnalyticSubjectAdapter(ReadProcessSubjectService(JdbcProcessSubjectReader(jdbc)))
        val actor = AnalyticActor("STAFF", "receptionist", "hotel")
        val access = ProcessCaseAccess({ _, _, _ -> }, { Instant.parse("2026-10-01T00:00:00Z") }, clock)
        val subscription =
            object : AnalyticSubscription {
                override fun requireAssigned(accommodationId: String) = Unit

                override fun includes(
                    accommodationId: String,
                    permission: String,
                ) = true
            }
        openAs = { who ->
            OpenProcessCaseService(
                work,
                { who },
                access,
                subscription,
                subjects,
                processes,
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
                JdbcProcessCaseSubjectRepository(jdbc),
            )
        }
        open = openAs(actor)
        step =
            RecordProcessStepService(
                work,
                { actor },
                access,
                subscription,
                events,
                JdbcProcessCaseClientStepRepository(jdbc),
                graphs,
                recorder,
                AnalyticBoundary(),
                clock,
            )
    }

    private fun opened() = open.execute(OpenProcessCaseCommand("hotel", "Process_CheckIn", "BOOKING", "booking-1")).caseId

    private fun report(
        caseId: String,
        element: String,
        lifecycle: String,
        seq: Long,
        next: String? = null,
    ) = step.execute(RecordProcessStepCommand("hotel", "Process_CheckIn", caseId, element, lifecycle, next, seq, null))

    private fun lifecycles(caseId: String) =
        jdbc.queryForList("select lifecycle from diflow_outbox where case_id=? order by sequence", String::class.java, caseId)

    private fun opening(
        subject: String,
        type: String,
        process: String = "Process_CheckIn",
        who: AnalyticActor? = null,
    ) = (who?.let(openAs) ?: open).execute(OpenProcessCaseCommand("hotel", process, type, subject)).caseId

    @Test fun `a case opens only about a booking, booking room or stay of its own accommodation`() {
        assertNotNull(opening("booking-1", "BOOKING"))
        assertNotNull(opening("stay-of-booking-1", "BOOKING_ROOM"))
        assertNotNull(opening("stay-of-booking-1", "RESERVATION"))
        listOf(
            "BOOKING" to "nope",
            "BOOKING_ROOM" to "booking-1",
            "BOOKING" to "booking-x",
            "BOOKING_ROOM" to "stay-of-booking-x",
        ).forEach {
            val failure = assertThrows(AnalyticOperationException::class.java) { opening(it.second, it.first) }
            assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure.kind, it.toString())
        }
        assertEquals(3, jdbc.queryForObject("select count(distinct case_id) from diflow_outbox", Int::class.java))
    }

    @Test fun `a guest opens a checkout case only about their own stay`() {
        val guest = AnalyticActor("GUEST", "stay-of-booking-1", "hotel")
        listOf("booking-1" to "BOOKING", "stay-of-booking-1" to "BOOKING_ROOM", "stay-of-booking-1" to "RESERVATION").forEach {
            assertNotNull(opening(it.first, it.second, "Process_Checkout", guest), it.toString())
        }
        listOf("booking-x" to "BOOKING", "stay-of-booking-x" to "RESERVATION", "hotel" to "ARRIVAL").forEach {
            val failure = assertThrows(AnalyticOperationException::class.java) { opening(it.first, it.second, "Process_Checkout", guest) }
            assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure.kind, it.toString())
        }
    }

    @Test fun `checkout follows a stay without a booking while keeping hotel and guest boundaries`() {
        listOf("hotel", "other").forEach { hotel ->
            jdbc.update(
                "insert into reservations(stay_kind,id,accommodation_id,expires_at,status) " +
                    "values ('WALK_IN',?,?,now()+interval '1 day','IN_HOUSE')",
                "walk-in-$hotel",
                hotel,
            )
        }
        val caseId = opening("walk-in-hotel", "BOOKING_ROOM", "Process_Checkout")
        val guest = AnalyticActor("GUEST", "walk-in-hotel", "hotel")
        assertEquals(caseId, opening("walk-in-hotel", "BOOKING_ROOM", "Process_Checkout", guest))
        assertEquals(caseId, opening("walk-in-hotel", "BOOKING_ROOM", "Process_Checkout"))
        listOf(
            "walk-in-other" to null,
            "missing-stay" to null,
            "stay-of-booking-1" to guest,
            "walk-in-other" to guest,
        ).forEach { (id, who) ->
            val failure =
                assertThrows(AnalyticOperationException::class.java) {
                    opening(id, "BOOKING_ROOM", "Process_Checkout", who)
                }
            assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure.kind)
            assertEquals("ANALYTIC_PROCESS_SUBJECT_NOT_FOUND", failure.code)
        }
        assertEquals(1, jdbc.queryForObject("select count(distinct case_id) from diflow_outbox", Int::class.java))
        assertEquals(1, jdbc.queryForObject("select count(*) from process_case_subjects", Int::class.java))
    }

    @Test fun `steps are recorded in a gap-free sequence on the opened version and replays add nothing`() {
        val caseId = opened()
        assertEquals(true, report(caseId, "Task_ClassifyGuestFlow", "START", 0).applied)
        assertEquals(false, report(caseId, "Task_ClassifyGuestFlow", "START", 0).applied)
        assertEquals(true, report(caseId, "Task_ClassifyGuestFlow", "COMPLETE", 1, "Task_ReceptionistInputInfo").applied)
        assertEquals(listOf("COMPLETE", "SCHEDULE", "START", "COMPLETE", "COMPLETE", "SCHEDULE"), lifecycles(caseId))
        assertEquals(
            (1..6).toList(),
            jdbc.queryForList("select sequence from diflow_outbox where case_id=? order by sequence", Int::class.java, caseId),
        )
        assertEquals(
            listOf(0L, 1L),
            jdbc.queryForList("select client_seq from process_case_client_steps where case_id=? order by 1", Long::class.java, caseId),
        )
    }

    @Test fun `a step that does not fit leaves neither events nor a used number`() {
        val caseId = opened()
        val failure = assertThrows(AnalyticOperationException::class.java) { report(caseId, "Task_ApproveCheckIn", "COMPLETE", 0) }
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure.kind)
        assertEquals(1, lifecycles(caseId).size)
        assertEquals(0, jdbc.queryForObject("select count(*) from process_case_client_steps", Int::class.java))
        assertEquals(true, report(caseId, "Task_ClassifyGuestFlow", "START", 0).applied)
    }

    @Test fun `the same step sent at once by many requests is applied exactly once`() {
        val caseId = opened()
        val pool = Executors.newFixedThreadPool(8)
        val go = CountDownLatch(1)
        try {
            val results =
                (1..8).map {
                    pool.submit<Boolean> {
                        go.await(5, TimeUnit.SECONDS)
                        report(caseId, "Task_ClassifyGuestFlow", "START", 0).applied
                    }
                }
            go.countDown()
            assertEquals(1, results.count { it.get(30, TimeUnit.SECONDS) })
        } finally {
            pool.shutdownNow()
        }
        assertEquals(listOf("COMPLETE", "SCHEDULE", "START"), lifecycles(caseId))
    }

    @Test fun `different numbers of one case are serialized by the case lock into one ordered history`() {
        val caseId = opened()
        report(caseId, "Task_ClassifyGuestFlow", "START", 0)
        val pool = Executors.newFixedThreadPool(2)
        val go = CountDownLatch(1)
        try {
            val jobs =
                listOf(1L, 2L).map { seq ->
                    pool.submit<Result<Boolean>> {
                        go.await(5, TimeUnit.SECONDS)
                        runCatching { report(caseId, "Task_ClassifyGuestFlow", "COMPLETE", seq, "Task_ReceptionistInputInfo").applied }
                    }
                }
            go.countDown()
            val outcomes = jobs.map { it.get(30, TimeUnit.SECONDS) }
            assertEquals(1, outcomes.count { it.getOrNull() == true })
            assertEquals(
                AnalyticOperationFailureKind.CONFLICT,
                (outcomes.single { it.isFailure }.exceptionOrNull() as AnalyticOperationException).kind,
            )
        } finally {
            pool.shutdownNow()
        }
        assertEquals(
            (1..jdbc.queryForObject("select count(*) from diflow_outbox where case_id=?", Int::class.java, caseId)!!).toList(),
            jdbc.queryForList("select sequence from diflow_outbox where case_id=? order by sequence", Int::class.java, caseId),
        )
    }
}
