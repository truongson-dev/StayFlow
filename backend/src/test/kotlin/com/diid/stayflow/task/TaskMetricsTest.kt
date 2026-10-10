package com.diid.stayflow.task

import com.diid.stayflow.task.adapter.outbound.metrics.TaskMetrics
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.sql.Timestamp

class TaskMetricsTest {
    private val registry = SimpleMeterRegistry()
    private val jdbc =
        JdbcTemplate(DriverManagerDataSource("jdbc:h2:mem:task-metrics;DB_CLOSE_DELAY=-1", "sa", "")).also {
            it.execute("drop table if exists requests")
            it.execute(
                "create table requests (id varchar primary key, status varchar not null, escalated_at timestamp, processing_escalated_at timestamp, deferred_at timestamp)",
            )
        }

    private var next = 0

    private fun task(
        status: String,
        escalated: Boolean = false,
        processingEscalated: Boolean = false,
        deferred: Boolean = false,
    ) = jdbc.update(
        "insert into requests(id, status, escalated_at, processing_escalated_at, deferred_at) values (?, ?, ?, ?, ?)",
        "t${next++}",
        status,
        if (escalated) Timestamp(0) else null,
        if (processingEscalated) Timestamp(0) else null,
        if (deferred) Timestamp(0) else null,
    )

    private fun open(state: String) =
        registry
            .get("stayflow.tasks.open")
            .tag("state", state)
            .gauge()
            .value()

    private fun overdue() = registry.get("stayflow.tasks.sla.overdue").gauge().value()

    private fun metrics() = TaskMetrics(jdbc).also { it.bindTo(registry) }

    @Test fun `the gauges have no value until the first refresh`() {
        val metrics = metrics()
        assertTrue(open("broadcasted").isNaN())
        assertTrue(overdue().isNaN())
        metrics.refresh()
        assertEquals(0.0, open("broadcasted"))
    }

    @Test fun `open tasks are counted per state, closed ones are not, and an empty state is zero`() {
        val metrics = metrics()
        repeat(3) { task("broadcasted") }
        task("claimed")
        task("escalated_to_reception")
        task("completed")
        task("cancelled_by_guest")
        task("cancelled_by_reception")
        metrics.refresh()
        assertEquals(3.0, open("broadcasted"))
        assertEquals(1.0, open("claimed"))
        assertEquals(1.0, open("escalated_to_reception"))
        assertEquals(0.0, open("force_assigned"))
    }

    @Test fun `an unheld task is overdue when it waited past its deadline, a held one when it is processed past its own`() {
        val metrics = metrics()
        task("broadcasted", escalated = true)
        task("escalated_to_reception", escalated = true)
        task("claimed", processingEscalated = true)
        task("force_assigned", processingEscalated = true)
        metrics.refresh()
        assertEquals(4.0, overdue())
    }

    @Test fun `a task stops being overdue for its waiting once somebody claims it`() {
        val metrics = metrics()
        task("claimed", escalated = true)
        task("force_assigned", escalated = true)
        task("broadcasted")
        task("completed", escalated = true, processingEscalated = true)
        metrics.refresh()
        assertEquals(0.0, overdue())
    }

    @Test fun `a task whose cleaning is deferred has its clocks paused and is open but not overdue`() {
        val metrics = metrics()
        task("broadcasted", escalated = true, deferred = true)
        task("claimed", processingEscalated = true, deferred = true)
        metrics.refresh()
        assertEquals(1.0, open("broadcasted"))
        assertEquals(1.0, open("claimed"))
        assertEquals(0.0, overdue())
    }

    @Test fun `scraping never queries the database, only a refresh does`() {
        val metrics = metrics()
        task("claimed")
        metrics.refresh()
        task("claimed")
        repeat(3) { assertEquals(1.0, open("claimed")) }
        metrics.refresh()
        assertEquals(2.0, open("claimed"))
    }
}
