package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcStaffWorkSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.PostgresProcessEventWakeup
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkPause
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.domain.model.StaffTaskCase
import com.diid.stayflow.analytic.domain.model.StaffTaskProcess
import com.diid.stayflow.analytic.domain.model.StaffTaskStep
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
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
class StaffWorkPostgresTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private lateinit var jdbc: JdbcTemplate
    private lateinit var source: JdbcStaffWorkSource
    private lateinit var recorder: ProcessEventRecorder
    private val ids: () -> String = { UUID.randomUUID().toString() }

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped = url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_staff_work_test"
        val data =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(data)
            .schemas("analytic_staff_work_test")
            .defaultSchema("analytic_staff_work_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(data)
        jdbc.execute("truncate diflow_outbox,accommodations,accommodation_owner cascade")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                "values('owner','work@example.test',?,'Owner',true,now(),now())",
            LoginIdentityFixture.forEmail(jdbc, "work@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,created_at,updated_at) " +
                "values('hotel','owner','hotel','HO','hotel','active',now(),now())",
        )
        source = JdbcStaffWorkSource(jdbc)
        recorder =
            ProcessEventRecorder(
                JdbcProcessEventRepository(jdbc, jacksonObjectMapper()),
                PostgresProcessEventWakeup(jdbc, "diflow_outbox"),
                Clock.fixed(now, ZoneOffset.UTC),
                "stayflow",
                "0.1",
            )
    }

    private fun ago(minutes: Long) = now.minus(Duration.ofMinutes(minutes))

    private fun move(
        caseId: String,
        step: StaffTaskStep,
        minutesAgo: Long,
        staff: String? = null,
    ) = recorder.record("hotel", StaffTaskProcess.ID, StaffTaskProcess.VERSION, caseId, ago(minutesAgo)) { history ->
        StaffTaskCase.advance(history, step, "task-$caseId", staff ?: "owner", staff, null, "MANUAL", ids)
    }

    @Test fun `a deferral and its resume become one pause of the task the person took`() {
        move("a", StaffTaskStep.SUBMITTED, 100)
        move("a", StaffTaskStep.CLAIMED, 90, "s1")
        move("a", StaffTaskStep.DEFERRED, 70)
        move("a", StaffTaskStep.RESUMED, 50, "s1")
        move("a", StaffTaskStep.COMPLETED, 30, "s1")

        val work = source.read("hotel", ago(200), now).single()

        assertEquals("s1", work.staffId)
        assertEquals(ago(90), work.startedAt)
        assertEquals(ago(30), work.endedAt)
        assertEquals(listOf(StaffWorkPause(ago(70), ago(50))), work.pauses)
    }

    @Test fun `a release never resumed leaves the task paused with no end`() {
        move("b", StaffTaskStep.SUBMITTED, 100)
        move("b", StaffTaskStep.CLAIMED, 90, "s1")
        move("b", StaffTaskStep.RELEASED, 40)

        val work = source.read("hotel", ago(200), now).single()

        assertNull(work.endedAt)
        assertEquals(listOf(StaffWorkPause(ago(40), null)), work.pauses)
    }

    @Test fun `work that never paused carries no pauses`() {
        move("c", StaffTaskStep.SUBMITTED, 100)
        move("c", StaffTaskStep.CLAIMED, 90, "s1")
        move("c", StaffTaskStep.COMPLETED, 60, "s1")

        assertEquals(emptyList<StaffWorkPause>(), source.read("hotel", ago(200), now).single().pauses)
    }
}
