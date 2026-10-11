package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublisher
import com.diid.stayflow.analytic.application.service.DispatchProcessEventsService
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.SingleConnectionDataSource
import java.time.Clock
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Opt-in outbox benchmark: a large delivered history, a backlog drained against a simulated DiFlow latency,
 * and the due scan measured before and after the churn. Run with ANALYTIC_OUTBOX_LOAD_TEST=true.
 */
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@EnabledIfEnvironmentVariable(named = "ANALYTIC_OUTBOX_LOAD_TEST", matches = "true")
@org.junit.jupiter.api.Tag("performance")
class ProcessEventOutboxLoadTest {
    private val history = env("ANALYTIC_OUTBOX_LOAD_HISTORY", 1_000_000)
    private val backlog = env("ANALYTIC_OUTBOX_LOAD_BACKLOG", 5_000)
    private val latencyMs = env("ANALYTIC_OUTBOX_LOAD_LATENCY_MS", 20).toLong()
    private val concurrency = env("ANALYTIC_OUTBOX_LOAD_CONCURRENCY", 8)

    @Test fun `due scan stays flat and dispatch drains the backlog`() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped =
            url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_outbox_load"
        // One reused connection, like a pooled runtime; dispatch transactions never overlap, only DiFlow calls run in parallel.
        val source =
            SingleConnectionDataSource(
                scoped,
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
                true,
            )
        Flyway
            .configure()
            .dataSource(source)
            .schemas("analytic_outbox_load")
            .defaultSchema("analytic_outbox_load")
            .load()
            .migrate()
        val jdbc = JdbcTemplate(source)
        val work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        val repository = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        jdbc.execute("truncate diflow_outbox,accommodations,accommodation_owner cascade")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "load@example.test",
            LoginIdentityFixture.forEmail(jdbc, "load@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','LD','hotel','active','EXTERNAL',now(),now())",
        )
        jdbc.update(
            """
            insert into diflow_outbox(event_id, client_source, accommodation_id, schema_version, process_id, process_version, case_id, sequence, element_id,
                element_instance_id, lifecycle, incoming_flow_ids, occurred_at, actor_id, attributes, attempt_count, next_attempt_at, sent_at, created_at, updated_at)
            select 'event-' ||
g, 'stayflow', 'hotel', '0.1', 'Process_GuestServiceRequest', 1, 'case-' ||
(g / 10), g % 10 + 1, 'Task_Load', 'instance-' ||
g,
                'START', '{Flow_1}', now() - interval '1 hour', 'staff', '{"task_id":"task"}', case when g <= ? then 1 else 0 end,
                now() - interval '1 minute', case when g <= ? then now() end, now() - interval '1 hour', now() - interval '1 hour'
            from generate_series(1, ?) g
            """.trimIndent(),
            history,
            history,
            history + backlog,
        )
        jdbc.execute("analyze diflow_outbox")

        val before = dueScanMillis(jdbc)
        val published = AtomicInteger()
        val sender = Executors.newVirtualThreadPerTaskExecutor()
        val dispatch =
            DispatchProcessEventsService(
                repository,
                work,
                ProcessEventPublisher {
                    Thread.sleep(latencyMs)
                    published.incrementAndGet()
                    ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED)
                },
                { _, _ -> },
                Clock.systemUTC(),
                sender,
                concurrency,
            )
        val started = System.nanoTime()
        try {
            while (published.get() < backlog) dispatch.execute()
        } finally {
            sender.close()
        }
        val seconds = (System.nanoTime() - started) / 1e9
        // Measured before autovacuum can run, so the index still holds every dead entry left by the churn.
        val after = dueScanMillis(jdbc)
        val plan = jdbc.queryForList("explain (analyze, buffers) $DUE_CLAIM", String::class.java)

        println(
            "outbox-load history=$history backlog=$backlog latencyMs=$latencyMs concurrency=$concurrency " +
                "throughput=%.1f events/s dueScanBefore=%.3f ms dueScanAfter=%.3f ms".format(backlog / seconds, before, after),
        )
        plan.forEach { println("outbox-load plan: $it") }
        assertEquals(
            history + backlog,
            jdbc.queryForObject("select count(*) from diflow_outbox where sent_at is not null", Int::class.java),
        )
        assertTrue(plan.any { requireNotNull(it).contains("diflow_outbox_due") }, "due scan must use the partial index")
    }

    /** Median server-side execution time of the claim query [JdbcProcessEventRepository.lockDue] runs. */
    private fun dueScanMillis(jdbc: JdbcTemplate): Double =
        (1..50)
            .map {
                jdbc
                    .queryForList("explain (analyze, format json) $DUE_CLAIM", String::class.java)
                    .single()
                    .let { Regex("\"Execution Time\": ([0-9.]+)").find(requireNotNull(it))!!.groupValues[1].toDouble() }
            }.sorted()[25]

    private fun env(
        name: String,
        default: Int,
    ) = System.getenv(name)?.toInt() ?: default

    private companion object {
        const val DUE_CLAIM =
            "select * from diflow_outbox where sent_at is null and failed_at is null and next_attempt_at <= now() " +
                "order by next_attempt_at, event_id limit 100 for update skip locked"
    }
}
