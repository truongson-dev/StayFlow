package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.application.port.outbound.ProcessStepFacts
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepKey
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepLifecycleSource
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import org.springframework.jdbc.core.JdbcTemplate

/** One batched query enriches snapshot steps from the exact outbox instance named by each entry sequence. */
class JdbcProcessStepLifecycleSource(
    private val jdbc: JdbcTemplate,
) : ProcessStepLifecycleSource {
    override fun read(
        processId: String,
        accommodationId: String,
        activity: ProcessActivity,
    ): Map<ProcessStepKey, ProcessStepFacts> {
        val visible =
            activity.cases.flatMap { case ->
                case.steps.map { Triple(case.caseId, it.sequence, case.lastSequence) }
            }
        if (visible.isEmpty()) return emptyMap()
        return jdbc
            .query({ connection ->
                connection
                    .prepareStatement(
                        """
                        select requested.case_id, requested.entered_sequence, entry.element_instance_id,
                            latest.lifecycle, task.task_id, assignment.assignee_id,
                            coalesce(assignment.assignment_known, false) as assignment_known, actor.actor_id,
                            processing.elapsed_seconds,
                            case when jsonb_typeof(entry.attributes->'processing_threshold_ms') = 'number'
                                then (entry.attributes->>'processing_threshold_ms')::numeric / 1000.0
                                else null end as threshold_seconds,
                            case when latest.lifecycle in ('COMPLETE','PI_ABORT','ATE_ABORT','WITHDRAW')
                                then latest.occurred_at else null end as left_at
                        from unnest(?::text[], ?::bigint[], ?::bigint[]) as requested(case_id, entered_sequence, last_sequence)
                        join diflow_outbox entry on entry.process_id=? and entry.accommodation_id=?
                            and entry.case_id=requested.case_id and entry.sequence=requested.entered_sequence
                        join lateral (
                            select event.lifecycle, event.occurred_at
                            from diflow_outbox event
                            where event.process_id=entry.process_id and event.accommodation_id=entry.accommodation_id
                                and event.case_id=entry.case_id and event.element_instance_id=entry.element_instance_id
                                and event.sequence between entry.sequence and requested.last_sequence
                                and event.lifecycle not in ('REASSIGN', 'OBSERVE')
                            order by event.sequence desc limit 1
                        ) latest on true
                        left join lateral (
                            select case when bool_or(ordered.lifecycle = 'START') then
                                greatest(0, coalesce(sum(extract(epoch from
                                    (coalesce(ordered.next_at, current_timestamp) - ordered.occurred_at)))
                                    filter (where ordered.lifecycle in ('START', 'RESUME')), 0))
                                else null end as elapsed_seconds
                            from (
                                select event.lifecycle, event.occurred_at,
                                    lead(event.occurred_at) over (order by event.sequence) as next_at
                                from diflow_outbox event
                                where event.process_id=entry.process_id and event.accommodation_id=entry.accommodation_id
                                    and event.case_id=entry.case_id and event.element_instance_id=entry.element_instance_id
                                    and event.sequence between entry.sequence and requested.last_sequence
                                    and event.lifecycle not in ('REASSIGN', 'OBSERVE')
                            ) ordered
                        ) processing on true
                        left join lateral (
                            select event.attributes->>'task_id' as task_id
                            from diflow_outbox event
                            where event.process_id=entry.process_id and event.accommodation_id=entry.accommodation_id
                                and event.case_id=entry.case_id and event.element_instance_id=entry.element_instance_id
                                and event.sequence between entry.sequence and requested.last_sequence
                                and jsonb_exists(event.attributes, 'task_id')
                            order by event.sequence desc limit 1
                        ) task on true
                        left join lateral (
                            select event.attributes->>'assignee_id' as assignee_id, true as assignment_known
                            from diflow_outbox event
                            where event.process_id=entry.process_id and event.accommodation_id=entry.accommodation_id
                                and event.case_id=entry.case_id and event.element_instance_id=entry.element_instance_id
                                and event.sequence between entry.sequence and requested.last_sequence
                                and jsonb_exists(event.attributes, 'assignee_id')
                            order by event.sequence desc limit 1
                        ) assignment on true
                        left join lateral (
                            select event.actor_id
                            from diflow_outbox event
                            where event.process_id=entry.process_id and event.accommodation_id=entry.accommodation_id
                                and event.case_id=entry.case_id and event.element_instance_id=entry.element_instance_id
                                and event.sequence between entry.sequence and requested.last_sequence
                                and event.actor_id is not null
                            order by event.sequence desc limit 1
                        ) actor on true
                        """.trimIndent(),
                    ).apply {
                        setArray(1, connection.createArrayOf("text", visible.map { it.first }.toTypedArray()))
                        setArray(2, connection.createArrayOf("bigint", visible.map { it.second }.toTypedArray()))
                        setArray(3, connection.createArrayOf("bigint", visible.map { it.third }.toTypedArray()))
                        setString(4, processId)
                        setString(5, accommodationId)
                    }
            }, { row, _ ->
                val facts =
                    ProcessStepFacts(
                        row.getString("element_instance_id"),
                        ProcessLifecycle.valueOf(row.getString("lifecycle")),
                        row.getTimestamp("left_at")?.toInstant(),
                        row.getString("task_id"),
                        row.getString("assignee_id"),
                        row.getBoolean("assignment_known"),
                        row.getBigDecimal("elapsed_seconds")?.toDouble(),
                        row.getBigDecimal("threshold_seconds")?.toDouble()?.takeIf { it > 0 },
                        row.getString("actor_id"),
                    )
                ProcessStepKey(row.getString("case_id"), row.getLong("entered_sequence")) to facts
            })
            .toMap()
    }
}
