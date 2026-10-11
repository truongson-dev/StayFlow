package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.application.port.outbound.StaffWorkInterval
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkPause
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkSource
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

/**
 * Reads each assigned step's start and completion from the BPMN event log, so open and finished work share one record,
 * with the stretches its task stood suspended.
 */
class JdbcStaffWorkSource(
    private val jdbc: JdbcTemplate,
) : StaffWorkSource {
    override fun read(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffWorkInterval> {
        val work = intervals(accommodationId, from, until)
        if (work.isEmpty()) return work
        val pauses = pauses(accommodationId, until, work.mapTo(HashSet()) { it.taskId })
        return if (pauses.isEmpty()) work else work.map { it.copy(pauses = pauses[it.taskId].orEmpty()) }
    }

    private fun intervals(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffWorkInterval> =
        jdbc.query(
            QUERY,
            { row, _ ->
                StaffWorkInterval(
                    row.getString("staff_id"),
                    row.getString("task_id"),
                    row.getString("case_id"),
                    row.getString("process_id"),
                    row.getString("element_id"),
                    row.getTimestamp("started_at").toInstant(),
                    row.getTimestamp("ended_at")?.toInstant(),
                )
            },
            accommodationId,
            Timestamp.from(until),
            Timestamp.from(from),
        )

    /** A suspension opens a pause and the next resume closes it; a suspension never resumed is still paused. */
    private fun pauses(
        accommodationId: String,
        until: Instant,
        taskIds: Set<String>,
    ): Map<String, List<StaffWorkPause>> {
        val open = HashMap<String, Instant>()
        val pauses = HashMap<String, MutableList<StaffWorkPause>>()
        jdbc.query(PAUSES, { row ->
            val task = row.getString("task_id")
            if (task !in taskIds) return@query
            val at = row.getTimestamp("occurred_at").toInstant()
            if (row.getString("lifecycle") == "SUSPEND") {
                open.putIfAbsent(task, at)
            } else {
                open.remove(task)?.let { pauses.getOrPut(task) { mutableListOf() } += StaffWorkPause(it, at) }
            }
        }, accommodationId, Timestamp.from(until))
        open.forEach { (task, at) -> pauses.getOrPut(task) { mutableListOf() } += StaffWorkPause(at, null) }
        return pauses
    }

    private companion object {
        const val PAUSES = """
            select o.attributes->>'task_id' as task_id, o.lifecycle, o.occurred_at
            from diflow_outbox o
            where o.accommodation_id=? and o.occurred_at<? and o.lifecycle in ('SUSPEND','RESUME')
                and o.attributes->>'task_id' is not null
            order by o.occurred_at
        """

        const val QUERY = """
            select o.attributes->>'assignee_id' as staff_id, o.attributes->>'task_id' as task_id,
                   min(o.case_id) as case_id, o.process_id, o.element_id,
                   min(o.occurred_at) filter (where o.lifecycle='START') as started_at,
                   max(o.occurred_at) filter (where o.lifecycle='COMPLETE') as ended_at
            from diflow_outbox o
            where o.accommodation_id=? and o.occurred_at<?
                and o.attributes->>'assignee_id' is not null and o.attributes->>'task_id' is not null
                and o.attributes->>'demo' is distinct from 'true'
                and o.attributes->>'measurement_kind' is distinct from 'marker'
                and o.lifecycle in ('START','COMPLETE')
            group by o.attributes->>'assignee_id', o.attributes->>'task_id', o.process_id, o.element_id
            having min(o.occurred_at) filter (where o.lifecycle='START') is not null
                and (max(o.occurred_at) filter (where o.lifecycle='COMPLETE') is null
                     or max(o.occurred_at) filter (where o.lifecycle='COMPLETE') >= ?)
            order by started_at
        """
    }
}
