package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseKey
import com.diid.stayflow.analytic.application.port.outbound.ProcessCasePage
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseRow
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSearch
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessCaseVisit
import com.diid.stayflow.analytic.domain.model.ProcessCaseStatus
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Connection
import java.sql.Timestamp

/**
 * Reads cases out of the BPMN event log with two statements: one groups the events of the cases active in the window
 * (served by `diflow_outbox_scope_timeline` and the case key `diflow_outbox_u1`), the other lists the visits of one page.
 */
class JdbcProcessCaseSource(
    private val jdbc: JdbcTemplate,
) : ProcessCaseSource {
    override fun page(
        scope: ProcessCaseScope,
        status: ProcessCaseStatus?,
        search: ProcessCaseSearch?,
        page: Int,
        size: Int,
    ): ProcessCasePage {
        val rows =
            jdbc.query({ connection ->
                connection.prepareStatement(PAGE).apply {
                    setString(1, scope.accommodationId)
                    setTimestamp(2, Timestamp.from(scope.activeFrom))
                    setTimestamp(3, Timestamp.from(scope.until))
                    setTimestamp(4, Timestamp.from(scope.endedFrom))
                    setArray(5, connection.texts(scope.processIds))
                    setArray(6, connection.texts(scope.endElements))
                    setArray(7, connection.texts(scope.endless))
                    setString(8, status?.name)
                    setBoolean(9, search != null)
                    setString(10, search?.idPrefix.orEmpty())
                    setArray(11, connection.texts(search?.elementIds.orEmpty()))
                    setArray(12, connection.texts(search?.staffIds.orEmpty()))
                    setInt(13, size)
                    setLong(14, page.toLong() * size)
                }
            }, { row, _ ->
                row.getLong("total") to
                    ProcessCaseRow(
                        row.getString("process_id"),
                        row.getString("case_id"),
                        ProcessCaseStatus.valueOf(row.getString("status")),
                        row.getTimestamp("started_at").toInstant(),
                        row.getTimestamp("ended_at")?.toInstant(),
                        row.getString("last_element_id"),
                        row.getString("assignee_id"),
                        row.getString("task_id"),
                        row.getString("abort_reason"),
                        row.getString("actor_id"),
                    )
            })
        val total = rows.firstOrNull()?.first ?: if (page > 0) page(scope, status, search, 0, 1).total else 0L
        return ProcessCasePage(total, rows.map { it.second })
    }

    override fun visits(
        accommodationId: String,
        cases: Collection<ProcessCaseKey>,
    ): Map<ProcessCaseKey, List<ProcessCaseVisit>> {
        if (cases.isEmpty()) return emptyMap()
        val keys = cases.toList()
        return jdbc
            .query({ connection ->
                connection.prepareStatement(VISITS).apply {
                    setArray(1, connection.createArrayOf("text", keys.map { it.processId }.toTypedArray()))
                    setArray(2, connection.createArrayOf("text", keys.map { it.caseId }.toTypedArray()))
                    setString(3, accommodationId)
                }
            }, { row, _ ->
                ProcessCaseKey(row.getString("process_id"), row.getString("case_id")) to
                    ProcessCaseVisit(
                        row.getString("element_id"),
                        row.getTimestamp("started_at").toInstant(),
                        row.getTimestamp("completed_at")?.toInstant(),
                        row.getString("assignee_id"),
                        row.getString("actor_id"),
                    )
            })
            .groupBy({ it.first }, { it.second })
    }

    private fun Connection.texts(values: Collection<String>) = createArrayOf("text", values.toTypedArray())

    private companion object {
        /**
         * A case ends when an end event completes (`COMPLETED`) or a `PI_ABORT` is recorded (`ABORTED`); a process that
         * draws no end event cannot tell, so its unaborted cases are `UNKNOWN`. Events a demo seed wrote are ignored.
         */
        const val PAGE = """
            with params as (
                select ?::text as accommodation_id, ?::timestamptz as active_from, ?::timestamptz as until,
                    ?::timestamptz as ended_from, ?::text[] as process_ids, ?::text[] as end_elements,
                    ?::text[] as endless, ?::text as status, ?::boolean as searching, ?::text as prefix,
                    ?::text[] as element_ids, ?::text[] as staff_ids
            ), candidates as (
                select distinct o.process_id, o.case_id
                from params p join diflow_outbox o on o.accommodation_id=p.accommodation_id
                    and o.occurred_at>=p.active_from and o.occurred_at<p.until
                where o.process_id=any(p.process_ids)
            ), grouped as (
                select e.process_id, e.case_id,
                    min(e.occurred_at) as started_at,
                    max(e.occurred_at) filter (where e.lifecycle='COMPLETE'
                        and (e.process_id || '/' || e.element_id)=any(p.end_elements)) as completed_at,
                    max(e.occurred_at) filter (where e.lifecycle='PI_ABORT') as aborted_at,
                    (array_agg(e.element_id order by e.sequence desc))[1] as last_element_id,
                    (array_agg(e.attributes->>'assignee_id' order by e.sequence desc)
                        filter (where jsonb_exists(e.attributes, 'assignee_id')))[1] as assignee_id,
                    case when bool_or(jsonb_exists(e.attributes, 'assignee_id')) then null
                        else (array_agg(e.actor_id order by e.sequence desc) filter (where e.actor_id is not null))[1] end as actor_id,
                    (array_agg(e.attributes->>'task_id' order by e.sequence desc)
                        filter (where jsonb_exists(e.attributes, 'task_id')))[1] as task_id,
                    (array_agg(e.attributes->>'reason' order by e.sequence desc)
                        filter (where e.lifecycle='PI_ABORT'))[1] as abort_reason,
                    coalesce(bool_or(e.element_id=any(p.element_ids)), false) as passed_step,
                    coalesce(bool_or(e.attributes->>'assignee_id'=any(p.staff_ids) or e.actor_id=any(p.staff_ids)), false) as held_by_staff
                from params p cross join candidates c
                join diflow_outbox e on e.process_id=c.process_id and e.case_id=c.case_id
                where e.accommodation_id=p.accommodation_id and e.attributes->>'demo' is distinct from 'true'
                group by e.process_id, e.case_id
            ), classified as (
                select g.*, case when g.completed_at is not null then 'COMPLETED' when g.aborted_at is not null then 'ABORTED'
                        when g.process_id=any(p.endless) then 'UNKNOWN' else 'RUNNING' end as status,
                    coalesce(g.completed_at, g.aborted_at) as ended_at
                from grouped g cross join params p
            ), listed as (
                select c.* from classified c cross join params p
                where (c.ended_at is null or c.ended_at>=p.ended_from)
                    and (p.status is null or c.status=p.status)
                    and (not p.searching or starts_with(lower(c.case_id), p.prefix) or c.passed_step or c.held_by_staff)
            )
            select l.process_id, l.case_id, l.status, l.started_at, l.ended_at, l.last_element_id, l.assignee_id, l.actor_id,
                l.task_id, l.abort_reason, count(*) over() as total
            from listed l
            order by case l.status when 'RUNNING' then 0 when 'UNKNOWN' then 1 else 2 end,
                case when l.ended_at is null then l.started_at end asc, l.ended_at desc, l.case_id
            limit ? offset ?
        """

        /** A visit runs from the first event of an element instance to its `COMPLETE`; an aborted one has no completion. */
        const val VISITS = """
            select e.process_id, e.case_id, e.element_id, min(e.sequence) as first_sequence,
                min(e.occurred_at) as started_at,
                max(e.occurred_at) filter (where e.lifecycle='COMPLETE') as completed_at,
                (array_agg(e.attributes->>'assignee_id' order by e.sequence desc)
                    filter (where jsonb_exists(e.attributes, 'assignee_id')))[1] as assignee_id,
                case when bool_or(jsonb_exists(e.attributes, 'assignee_id')) then null
                    else (array_agg(e.actor_id order by e.sequence desc) filter (where e.actor_id is not null))[1] end as actor_id
            from unnest(?::text[], ?::text[]) as requested(process_id, case_id)
            join diflow_outbox e on e.process_id=requested.process_id and e.case_id=requested.case_id
            where e.accommodation_id=? and e.attributes->>'demo' is distinct from 'true'
            group by e.process_id, e.case_id, e.element_id, e.element_instance_id
            order by e.process_id, e.case_id, first_sequence
        """
    }
}
