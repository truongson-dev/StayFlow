package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant

class JdbcProcessEventRepository(
    private val jdbc: JdbcTemplate,
    private val json: ObjectMapper,
) : ProcessEventRepository {
    private val attributesType = object : TypeReference<LinkedHashMap<String, Any?>>() {}

    override fun lockForRecovery(
        accommodationId: String,
        eventId: String,
    ): ProcessEvent? =
        jdbc
            .query(
                "select * from diflow_outbox where accommodation_id=? and event_id=? for update",
                mapper,
                accommodationId,
                eventId,
            ).singleOrNull()

    override fun failedEvents(
        accommodationId: String,
        afterEventId: String?,
        limit: Int,
    ): List<ProcessEvent> =
        if (afterEventId == null) {
            jdbc.query(
                "select * from diflow_outbox where accommodation_id=? and failed_at is not null order by event_id limit ?",
                mapper,
                accommodationId,
                limit,
            )
        } else {
            jdbc.query(
                "select * from diflow_outbox where accommodation_id=? and failed_at is not null and event_id>? order by event_id limit ?",
                mapper,
                accommodationId,
                afterEventId,
                limit,
            )
        }

    override fun lockCase(
        processId: String,
        caseId: String,
    ) {
        jdbc.query("select pg_advisory_xact_lock(hashtext(?), hashtext(?))", { _ -> }, processId, caseId)
    }

    override fun caseVersion(
        processId: String,
        caseId: String,
    ): Int? =
        jdbc
            .queryForList(
                "select process_version from diflow_outbox where process_id=? and case_id=? order by sequence limit 1",
                Int::class.java,
                processId,
                caseId,
            ).firstOrNull()

    override fun caseEvents(
        processId: String,
        caseId: String,
    ): List<ProcessEvent> =
        jdbc.query("select * from diflow_outbox where process_id=? and case_id=? order by sequence", mapper, processId, caseId)

    override fun insert(event: ProcessEvent) {
        jdbc.update { connection ->
            connection
                .prepareStatement(
                    """
                    insert into diflow_outbox(event_id, client_source, accommodation_id, schema_version, process_id, process_version, case_id,
                        sequence, element_id, element_instance_id, lifecycle, incoming_flow_ids, occurred_at, actor_id, attributes,
                        attempt_count, next_attempt_at, sent_at, failed_at, failure_reason, created_at, updated_at)
                    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?)
                    """.trimIndent(),
                ).apply {
                    setString(1, event.eventId)
                    setString(2, event.clientSource)
                    setString(3, event.accommodationId)
                    setString(4, event.schemaVersion)
                    setString(5, event.processId)
                    setInt(6, event.processVersion)
                    setString(7, event.caseId)
                    setInt(8, event.sequence)
                    setString(9, event.elementId)
                    setString(10, event.elementInstanceId)
                    setString(11, event.lifecycle.name)
                    setArray(12, connection.createArrayOf("text", event.incomingFlowIds.toTypedArray()))
                    setTimestamp(13, Timestamp.from(event.occurredAt))
                    setString(14, event.actorId)
                    setString(15, json.writeValueAsString(event.attributes))
                    setInt(16, event.attemptCount)
                    setTimestamp(17, Timestamp.from(event.nextAttemptAt))
                    setTimestamp(18, event.sentAt?.let(Timestamp::from))
                    setTimestamp(19, event.failedAt?.let(Timestamp::from))
                    setString(20, event.failureReason)
                    setTimestamp(21, Timestamp.from(event.createdAt))
                    setTimestamp(22, Timestamp.from(event.updatedAt))
                }
        }
    }

    /** Served by `diflow_outbox_element_timeline` (V0_1_3); the case key checks that nothing follows the event. */
    override fun lastOfCases(
        processId: String,
        elementId: String,
        lifecycle: ProcessLifecycle,
        since: Instant,
        limit: Int,
    ): List<ProcessEvent> =
        jdbc.query(
            "select o.* from diflow_outbox o where o.process_id=? and o.element_id=? and o.lifecycle=? and o.occurred_at>=? " +
                "and not exists (select 1 from diflow_outbox n where n.process_id=o.process_id and n.case_id=o.case_id " +
                "and n.sequence>o.sequence) order by o.occurred_at, o.case_id limit ?",
            mapper,
            processId,
            elementId,
            lifecycle.name,
            Timestamp.from(since),
            limit,
        )

    override fun lockDue(
        now: Instant,
        limit: Int,
    ): List<ProcessEvent> =
        jdbc.query(
            "select * from diflow_outbox where sent_at is null and failed_at is null and next_attempt_at<=? " +
                "order by next_attempt_at, event_id limit ? for update skip locked",
            mapper,
            Timestamp.from(now),
            limit,
        )

    override fun lockPending(eventIds: Collection<String>): List<ProcessEvent> =
        if (eventIds.isEmpty()) {
            emptyList()
        } else {
            jdbc.query({ connection ->
                connection
                    .prepareStatement(
                        "select * from diflow_outbox where event_id = any(?) and sent_at is null and " +
                            "failed_at is null order by event_id for update",
                    ).apply { setArray(1, connection.createArrayOf("text", eventIds.toTypedArray())) }
            }, mapper)
        }

    override fun nextAttemptAt(): Instant? =
        jdbc
            .queryForObject(
                "select min(next_attempt_at) from diflow_outbox where sent_at is null and failed_at is null",
                Timestamp::class.java,
            )?.toInstant()

    /** One statement for the whole batch; only delivery columns ever change. */
    override fun updateDeliveries(events: Collection<ProcessEvent>) {
        if (events.isEmpty()) return
        jdbc.update { connection ->
            connection
                .prepareStatement(
                    """
                    update diflow_outbox o set attempt_count=u.attempt_count, next_attempt_at=u.next_attempt_at, sent_at=u.sent_at,
                        failed_at=u.failed_at, failure_reason=u.failure_reason, updated_at=u.updated_at
                    from unnest(?::text[], ?::integer[], ?::timestamptz[], ?::timestamptz[], ?::timestamptz[], ?::text[], ?::timestamptz[])
                        as u(event_id, attempt_count, next_attempt_at, sent_at, failed_at, failure_reason, updated_at)
                    where o.event_id=u.event_id
                    """.trimIndent(),
                ).apply {
                    fun array(
                        type: String,
                        values: List<Any?>,
                    ) = connection.createArrayOf(type, values.toTypedArray())
                    val rows = events.toList()
                    setArray(1, array("text", rows.map { it.eventId }))
                    setArray(2, array("integer", rows.map { it.attemptCount }))
                    setArray(3, array("timestamptz", rows.map { Timestamp.from(it.nextAttemptAt) }))
                    setArray(4, array("timestamptz", rows.map { it.sentAt?.let(Timestamp::from) }))
                    setArray(5, array("timestamptz", rows.map { it.failedAt?.let(Timestamp::from) }))
                    setArray(6, array("text", rows.map { it.failureReason }))
                    setArray(7, array("timestamptz", rows.map { Timestamp.from(it.updatedAt) }))
                }
        }
    }

    /** Served by the partial index `diflow_outbox_failed`, so it never walks the sent history. */
    override fun failedCount(): Long =
        jdbc.queryForObject("select count(*) from diflow_outbox where failed_at is not null", Long::class.java) ?: 0

    private val mapper =
        RowMapper { rs, _ ->
            @Suppress("UNCHECKED_CAST")
            ProcessEvent.rehydrate(
                rs.getString("event_id"),
                rs.getString("client_source"),
                rs.getString("accommodation_id"),
                rs.getString("schema_version"),
                rs.getString("process_id"),
                rs.getInt("process_version"),
                rs.getString("case_id"),
                rs.getInt("sequence"),
                rs.getString("element_id"),
                rs.getString("element_instance_id"),
                ProcessLifecycle.valueOf(rs.getString("lifecycle")),
                (rs.getArray("incoming_flow_ids").array as Array<String>).toList(),
                rs.getTimestamp("occurred_at").toInstant(),
                rs.getString("actor_id"),
                json.readValue(rs.getString("attributes"), attributesType),
                rs.getInt("attempt_count"),
                rs.getTimestamp("next_attempt_at").toInstant(),
                rs.getTimestamp("sent_at")?.toInstant(),
                rs.getTimestamp("failed_at")?.toInstant(),
                rs.getString("failure_reason"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant(),
            )
        }
}
