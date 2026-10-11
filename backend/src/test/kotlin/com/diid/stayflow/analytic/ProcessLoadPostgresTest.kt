package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessLoadSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.PostgresProcessEventWakeup
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadScope
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProgress
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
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
class ProcessLoadPostgresTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private val midnight = Instant.parse("2026-10-26T00:00:00Z")
    private lateinit var jdbc: JdbcTemplate
    private lateinit var source: JdbcProcessLoadSource
    private lateinit var recorder: ProcessEventRecorder
    private val ids: () -> String = { UUID.randomUUID().toString() }

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped = url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_load_test"
        val data =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(data)
            .schemas("analytic_load_test")
            .defaultSchema("analytic_load_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(data)
        jdbc.execute("truncate diflow_outbox,accommodations,accommodation_owner cascade")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                "values('owner','load@example.test',?,'Owner',true,now(),now())",
            LoginIdentityFixture.forEmail(jdbc, "load@example.test", "x"),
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
        source = JdbcProcessLoadSource(jdbc)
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
        hotel: String = "hotel",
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

    private val ends = setOf("${GuestServiceRequestProcess.ID}/${GuestServiceRequestProcess.END_REQUEST_COMPLETED}")
    private val perform = setOf(GuestServiceRequestProcess.PERFORM_SERVICE)

    private fun scope(
        days: Long = 1,
        hotel: String = "hotel",
        standards: Set<String> = perform,
        limit: Int = 100,
        process: String = GuestServiceRequestProcess.ID,
    ) = ProcessLoadScope(hotel, process, ends, standards, midnight.minus(Duration.ofDays(days - 1)), now, limit)

    private fun load(scope: ProcessLoadScope = scope()) = source.cases(scope).associateBy { it.caseId }

    private fun seed() {
        request("run", ago(Duration.ofMinutes(55)), Triple(GuestServiceRequestStep.CLAIMED, "s1", Duration.ofMinutes(40)))
        request(
            "done",
            ago(Duration.ofHours(2)),
            Triple(GuestServiceRequestStep.CLAIMED, "s2", Duration.ofMinutes(100)),
            Triple(GuestServiceRequestStep.COMPLETED, "s2", Duration.ofHours(1)),
        )
        request(
            "quit-working",
            ago(Duration.ofHours(3)),
            Triple(GuestServiceRequestStep.CLAIMED, "s2", Duration.ofMinutes(150)),
            Triple(GuestServiceRequestStep.STAY_ENDED, null, Duration.ofMinutes(100)),
        )
        request("quit-early", ago(Duration.ofMinutes(90)), Triple(GuestServiceRequestStep.STAY_ENDED, null, Duration.ofMinutes(30)))
        request("untouched", ago(Duration.ofMinutes(20)))
        request(
            "old-done",
            ago(Duration.ofDays(2)),
            Triple(GuestServiceRequestStep.CLAIMED, "s2", Duration.ofDays(2).minusMinutes(5)),
            Triple(GuestServiceRequestStep.COMPLETED, "s2", Duration.ofDays(2).minusMinutes(10)),
        )
        request("carried", ago(Duration.ofHours(11)), Triple(GuestServiceRequestStep.CLAIMED, "s2", Duration.ofHours(5)))
        request("stuck", ago(Duration.ofDays(3)))
        request("elsewhere", ago(Duration.ofMinutes(10)), hotel = "other")
    }

    @Test fun `only the cases of the process and hotel that started today are read, in latest start first order`() {
        seed()

        assertEquals(
            listOf("untouched", "run", "quit-early", "done", "quit-working"),
            source.cases(scope()).map { it.caseId },
        )
        assertEquals(listOf("elsewhere"), source.cases(scope(hotel = "other")).map { it.caseId })
        assertEquals(emptyList<String>(), source.cases(scope(process = "Process_Checkout")).map { it.caseId })
    }

    @Test fun `a case that started before the window is not counted though it had events inside it`() {
        seed()

        assertEquals(false, "carried" in load(scope(days = 1)))
        assertEquals(true, "carried" in load(scope(days = 7)))
        assertEquals(false, "old-done" in load(scope(days = 1)))
        assertEquals(true, "old-done" in load(scope(days = 7)))
        assertEquals(
            false,
            "stuck" in load(scope(days = 30).copy(from = ago(Duration.ofDays(2)))),
            "a case with no event in the window is not a candidate",
        )
    }

    @Test fun `a case starts at its first event, not at its completion`() {
        seed()

        val cases = load()

        assertEquals(ago(Duration.ofHours(2)), cases.getValue("done").startedAt)
        assertEquals(ago(Duration.ofMinutes(55)), cases.getValue("run").startedAt)
    }

    @Test fun `a finished step lasts from its first event to its completion`() {
        seed()

        val visit = load().getValue("done").visits.single()

        assertEquals(GuestServiceRequestProcess.PERFORM_SERVICE, visit.elementId)
        assertEquals(Duration.ofMinutes(40).seconds.toDouble(), visit.seconds, 1.0)
    }

    @Test fun `a step still running counts the time elapsed up to now`() {
        seed()

        val visit = load().getValue("run").visits.single()

        assertEquals(Duration.ofMinutes(40).seconds.toDouble(), visit.seconds, 1.0)
    }

    @Test fun `an aborted case keeps the time its step ran until the abort and one that never reached a step has none`() {
        seed()

        val cases = load()

        assertEquals(
            Duration.ofMinutes(50).seconds.toDouble(),
            cases
                .getValue("quit-working")
                .visits
                .single()
                .seconds,
            1.0,
        )
        assertEquals(emptyList<Any>(), cases.getValue("quit-early").visits)
        assertEquals(emptyList<Any>(), cases.getValue("untouched").visits)
    }

    @Test fun `only the steps that have a standard are measured`() {
        seed()

        assertEquals(emptyList<Any>(), load(scope(standards = emptySet())).getValue("done").visits)
        assertEquals(emptyList<Any>(), load(scope(standards = setOf("Task_Other"))).getValue("done").visits)
    }

    @Test fun `events written by a demo seed are ignored`() {
        seed()
        jdbc.update("update diflow_outbox set attributes=attributes || '{\"demo\":true}'::jsonb where case_id='done'")

        assertEquals(false, "done" in load())
    }

    @Test fun `the number of cases read is bounded to the latest starts`() {
        seed()

        assertEquals(listOf("untouched", "run"), source.cases(scope(limit = 2)).map { it.caseId })
    }
}
