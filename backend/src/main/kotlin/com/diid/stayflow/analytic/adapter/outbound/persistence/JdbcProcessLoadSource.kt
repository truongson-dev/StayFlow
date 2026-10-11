package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadCase
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadScope
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessLoadVisit
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp

/**
 * Reads the cases that started in a window out of the BPMN event log with one statement: the cases active in the window
 * are found on `diflow_outbox_scope_timeline`, folded on the case key `diflow_outbox_u1`, and the ones whose first event
 * lies in the window keep the length of each visit of a step that has a standard.
 */
class JdbcProcessLoadSource(
    private val jdbc: JdbcTemplate,
) : ProcessLoadSource {
    override fun cases(scope: ProcessLoadScope): List<ProcessLoadCase> =
        jdbc.query({ connection ->
            connection.prepareStatement(CASES).apply {
                setString(1, scope.accommodationId)
                setString(2, scope.processId)
                setTimestamp(3, Timestamp.from(scope.from))
                setTimestamp(4, Timestamp.from(scope.until))
                setArray(5, connection.createArrayOf("text", scope.endElements.toTypedArray()))
                setArray(6, connection.createArrayOf("text", scope.standardElements.toTypedArray()))
                setInt(7, scope.limit)
            }
        }, { row, _ ->
            val elements = row.getArray("element_ids").array as Array<*>
            val seconds = row.getArray("seconds").array as Array<*>
            ProcessLoadCase(
                row.getString("case_id"),
                row.getTimestamp("started_at").toInstant(),
                elements.indices.map { ProcessLoadVisit(elements[it] as String, (seconds[it] as Number).toDouble()) },
            )
        })

    private companion object {
        /**
         * A case starts at its first event and ends at the completion of an end event or at a `PI_ABORT`. A visit runs
         * from the first event of a step instance to its `COMPLETE` (or its abort); one still open runs to the end of
         * its case, or to now while the case is open. Events a demo seed wrote are ignored.
         */
        const val CASES = """
            with params as (
                select ?::text as accommodation_id, ?::text as process_id, ?::timestamptz as from_at, ?::timestamptz as until_at,
                    ?::text[] as end_elements, ?::text[] as standard_elements, ?::int as case_limit
            ), candidates as (
                select distinct o.case_id
                from params p join diflow_outbox o on o.accommodation_id=p.accommodation_id
                    and o.occurred_at>=p.from_at and o.occurred_at<p.until_at
                where o.process_id=p.process_id
            ), started as (
                select e.case_id,
                    min(e.occurred_at) as started_at,
                    coalesce(
                        max(e.occurred_at) filter (where e.lifecycle='COMPLETE'
                            and (e.process_id || '/' || e.element_id)=any(p.end_elements)),
                        max(e.occurred_at) filter (where e.lifecycle='PI_ABORT')
                    ) as ended_at
                from params p cross join candidates c
                join diflow_outbox e on e.process_id=p.process_id and e.case_id=c.case_id
                where e.accommodation_id=p.accommodation_id and e.attributes->>'demo' is distinct from 'true'
                group by e.case_id, p.from_at, p.until_at
                having min(e.occurred_at)>=p.from_at and min(e.occurred_at)<p.until_at
                order by min(e.occurred_at) desc, e.case_id
                limit (select case_limit from params)
            ), visits as (
                select s.case_id, e.element_id, min(e.occurred_at) as entered_at,
                    coalesce(
                        max(e.occurred_at) filter (where e.lifecycle='COMPLETE'),
                        max(e.occurred_at) filter (where e.lifecycle in ('ATE_ABORT','WITHDRAW','PI_ABORT')),
                        s.ended_at, p.until_at
                    ) as left_at
                from params p cross join started s
                join diflow_outbox e on e.process_id=p.process_id and e.case_id=s.case_id
                where e.accommodation_id=p.accommodation_id and e.attributes->>'demo' is distinct from 'true'
                    and e.element_id=any(p.standard_elements)
                group by s.case_id, e.element_id, e.element_instance_id, s.ended_at, p.until_at
            )
            select s.case_id, s.started_at,
                coalesce(array_agg(v.element_id order by v.entered_at) filter (where v.element_id is not null), '{}') as element_ids,
                coalesce(array_agg(greatest(0, extract(epoch from (v.left_at - v.entered_at)))::float8 order by v.entered_at)
                    filter (where v.element_id is not null), '{}'::float8[]) as seconds
            from started s left join visits v on v.case_id=s.case_id
            group by s.case_id, s.started_at
            order by s.started_at desc, s.case_id
        """
    }
}
