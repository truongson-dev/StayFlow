package com.diid.stayflow.task.adapter.outbound.metrics

import com.diid.stayflow.shared.infrastructure.metrics.MetricNames
import com.diid.stayflow.shared.infrastructure.metrics.MetricsSnapshot
import com.diid.stayflow.shared.infrastructure.metrics.MetricsSnapshotSource
import com.diid.stayflow.task.domain.model.TaskStatus
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.binder.MeterBinder
import org.springframework.jdbc.core.JdbcTemplate

/**
 * The work queue as a monitoring system sees it. One grouped query fills a snapshot once a minute (see
 * [MetricsSnapshotSource]); the gauges only read it.
 *
 * - `stayflow_tasks_open{state}`: tasks not finished, per open status ([TaskStatus.OPEN]); a state with no task is 0.
 * - `stayflow_tasks_sla_overdue`: open tasks that are past the deadline of the clock that is running for them. A task
 *   nobody holds (`broadcasted`, `escalated_to_reception`) runs the waiting SLA, whose breach the deadline scheduler
 *   stamps in `escalated_at`; a task someone holds (`claimed`, `force_assigned`) runs the processing SLA, stamped in
 *   `processing_escalated_at`. `escalated_at` is kept as history once a task is claimed, so a claimed task is overdue only
 *   if it is late in being processed, not because it once waited too long. A task whose cleaning is deferred
 *   (`deferred_at`) has both clocks paused by the Task domain (`Task.defer`), so it is not overdue until it resumes. The
 *   stamps are written by the scheduler within its lag of the deadline, so the gauge follows the SLA the staff are
 *   alerted by.
 */
class TaskMetrics(
    private val jdbc: JdbcTemplate,
) : MeterBinder,
    MetricsSnapshotSource {
    private data class Counts(
        val open: Map<String, Long>,
        val overdue: Long,
    )

    private val snapshot = MetricsSnapshot<Counts>()

    override fun bindTo(registry: MeterRegistry) {
        TaskStatus.OPEN.forEach { status ->
            Gauge
                .builder(MetricNames.TASKS_OPEN) { snapshot.reading { (it.open[status.code] ?: 0L).toDouble() } }
                .description("Tasks not finished yet, per status; NaN until the first refresh")
                .tag("state", status.code)
                .register(registry)
        }
        Gauge
            .builder(MetricNames.TASKS_SLA_OVERDUE) { snapshot.reading { it.overdue.toDouble() } }
            .description("Open tasks past the deadline of their running SLA clock (waiting if unheld, processing if held)")
            .register(registry)
    }

    override fun refresh() {
        val waiting = listOf(TaskStatus.BROADCASTED, TaskStatus.ESCALATED_TO_RECEPTION).map { it.code }
        val held = listOf(TaskStatus.CLAIMED, TaskStatus.FORCE_ASSIGNED).map { it.code }
        val rows =
            jdbc.query(
                "select status, count(*), count(*) filter (where deferred_at is null and " +
                    "((status in (${waiting.marks()}) and escalated_at is not null) or " +
                    "(status in (${held.marks()}) and processing_escalated_at is not null))) " +
                    "from requests where status in (${(waiting + held).marks()}) group by status",
                { rs, _ -> Triple(rs.getString(1), rs.getLong(2), rs.getLong(3)) },
                *(waiting + held + waiting + held).toTypedArray(),
            )
        snapshot.set(Counts(rows.associate { it.first to it.second }, rows.sumOf { it.third }))
    }

    private fun List<String>.marks() = joinToString(",") { "?" }
}
