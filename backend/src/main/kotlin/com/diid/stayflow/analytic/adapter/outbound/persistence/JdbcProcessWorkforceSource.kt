package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.application.port.outbound.ProcessWorkCandidate
import com.diid.stayflow.analytic.application.port.outbound.ProcessWorkforceSource
import com.diid.stayflow.analytic.application.port.outbound.StaffCompletionWindow
import com.diid.stayflow.analytic.application.result.CompletedProcessWork
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

/** Returns assigned process task candidates; the Task-owned outcome port confirms terminal completion. */
class JdbcProcessWorkforceSource(
    private val jdbc: JdbcTemplate,
) : ProcessWorkforceSource {
    override fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
        windows: List<StaffCompletionWindow>,
        until: Instant,
    ): List<ProcessWorkCandidate> {
        if (windows.isEmpty()) return emptyList()
        return jdbc.query({ connection ->
            connection.prepareStatement(QUERY).apply {
                setArray(1, connection.createArrayOf("text", windows.map { it.staffId }.toTypedArray()))
                setArray(2, connection.createArrayOf("timestamptz", windows.map { Timestamp.from(it.from) }.toTypedArray()))
                setString(3, accommodationId)
                setString(4, processId)
                setInt(5, processVersion)
                setTimestamp(6, Timestamp.from(until))
            }
        }, { row, _ ->
            ProcessWorkCandidate(
                row.getString("staff_id"),
                CompletedProcessWork(
                    row.getString("task_id"),
                    row.getString("case_id"),
                    row.getString("element_id"),
                    row.getTimestamp("occurred_at").toInstant(),
                ),
                row.getTimestamp("occurred_at").toInstant(),
            )
        })
    }

    private companion object {
        const val QUERY = """
            with requested as (
                select * from unnest(?::text[], ?::timestamptz[]) as r(staff_id, since)
            ), completed as (
                select distinct on (o.attributes->>'task_id')
                    r.staff_id, o.attributes->>'task_id' as task_id, o.case_id, o.element_id, o.occurred_at
                from requested r join diflow_outbox o on o.attributes->>'assignee_id'=r.staff_id
                where o.accommodation_id=? and o.process_id=? and o.process_version=?
                    and o.lifecycle='COMPLETE' and o.attributes->>'task_id' is not null
                    and o.attributes->>'demo' is distinct from 'true'
                    and o.attributes->>'measurement_kind' is distinct from 'marker'
                    and o.occurred_at>=r.since and o.occurred_at<?
                order by o.attributes->>'task_id', o.sequence desc
            )
            select * from completed order by staff_id, occurred_at desc, task_id
        """
    }
}
