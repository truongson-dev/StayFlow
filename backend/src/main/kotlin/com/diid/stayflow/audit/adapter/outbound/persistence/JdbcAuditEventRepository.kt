package com.diid.stayflow.audit.adapter.outbound.persistence

import com.diid.stayflow.audit.domain.model.AuditActorOption
import com.diid.stayflow.audit.domain.model.AuditEvent
import com.diid.stayflow.audit.domain.model.AuditFilter
import com.diid.stayflow.audit.domain.model.AuditLink
import com.diid.stayflow.audit.domain.model.AuditRoomOption
import com.diid.stayflow.audit.domain.port.outbound.AuditEventRepository
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant

/** Parameterized, tenant-scoped queries. Links use EXISTS so one event never multiplies across matching entities. */
class JdbcAuditEventRepository(
    private val jdbc: NamedParameterJdbcTemplate,
    private val json: ObjectMapper,
) : AuditEventRepository {
    override fun append(event: AuditEvent) {
        val count =
            jdbc.update(
                """
                INSERT INTO hotel_audit_events(id,accommodation_id,action_code,actor_type,actor_id,target_type,target_id,
                  occurred_at,recorded_at,changes,details,reason,deduplication_key,correlation_id,actor_name)
                VALUES(:id,:hotel,:action,:actorType,:actorId,:targetType,:targetId,:occurred,:recorded,
                  CAST(:changes AS jsonb),CAST(:details AS jsonb),:reason,:dedup,:correlation,:actorName)
                ON CONFLICT(accommodation_id,deduplication_key) DO NOTHING
                """.trimIndent(),
                mapOf(
                    "id" to event.id,
                    "hotel" to event.accommodationId,
                    "action" to event.actionCode,
                    "actorType" to event.actorType,
                    "actorId" to event.actorId,
                    "targetType" to event.targetType,
                    "targetId" to event.targetId,
                    "occurred" to Timestamp.from(event.occurredAt),
                    "recorded" to Timestamp.from(event.recordedAt),
                    "changes" to json.writeValueAsString(event.changes),
                    "details" to json.writeValueAsString(event.details),
                    "reason" to event.reason,
                    "dedup" to event.deduplicationKey,
                    "correlation" to event.correlationId,
                    "actorName" to event.actorName,
                ),
            )
        if (count == 0) {
            val storedId =
                jdbc.queryForObject(
                    "SELECT id FROM hotel_audit_events WHERE accommodation_id=:hotel AND deduplication_key=:key",
                    mapOf("hotel" to event.accommodationId, "key" to event.deduplicationKey),
                    String::class.java,
                ) ?: error("Audit deduplication row missing")
            val stored = find(event.accommodationId, storedId) ?: error("Audit deduplication row missing")
            // Timestamps, display names and labels may differ on a retry; immutable business intent must not.
            check(
                stored.actionCode == event.actionCode && stored.actorType == event.actorType && stored.actorId == event.actorId &&
                    stored.targetType == event.targetType && stored.targetId == event.targetId && stored.reason == event.reason &&
                    stored.correlationId == event.correlationId && sameJson(stored.changes, event.changes) &&
                    sameJson(stored.details, event.details) &&
                    stored.links.map { it.entityType to it.entityId }.toSet() == event.links.map { it.entityType to it.entityId }.toSet(),
            ) { "Audit deduplication key reused for different business intent" }
            return
        }
        event.links.forEach { link ->
            jdbc.update(
                """INSERT INTO hotel_audit_event_links(accommodation_id,event_id,entity_type,entity_id,entity_label)
                VALUES(:hotel,:event,:type,:id,:label)""",
                mapOf(
                    "hotel" to event.accommodationId,
                    "event" to event.id,
                    "type" to link.entityType,
                    "id" to link.entityId,
                    "label" to link.entityLabel,
                ),
            )
        }
    }

    private fun sameJson(
        left: Map<String, Any?>,
        right: Map<String, Any?>,
    ): Boolean = json.readTree(json.writeValueAsString(left)) == json.readTree(json.writeValueAsString(right))

    override fun list(filter: AuditFilter): List<AuditEvent> {
        val where = mutableListOf("e.accommodation_id=:hotel", "e.occurred_at>=:from", "e.occurred_at<:to")
        val params =
            mutableMapOf<String, Any?>(
                "hotel" to filter.accommodationId,
                "from" to Timestamp.from(filter.from),
                "to" to Timestamp.from(filter.to),
                "limit" to filter.size + 1,
            )
        if (filter.actions.isNotEmpty()) {
            where += "e.action_code IN (:actions)"
            params["actions"] = filter.actions
        }
        if (filter.actorType != null) {
            where += "e.actor_type=:actorType"
            params["actorType"] = filter.actorType
        }
        if (filter.actorId != null) {
            where += "e.actor_id=:actorId"
            params["actorId"] = filter.actorId
        }
        if (filter.entityType != null || filter.entityId != null) {
            val predicates = mutableListOf("l.accommodation_id=e.accommodation_id", "l.event_id=e.id")
            if (filter.entityType != null) {
                predicates += "l.entity_type=:entityType"
                params["entityType"] = filter.entityType
            }
            if (filter.entityId != null) {
                predicates += "l.entity_id=:entityId"
                params["entityId"] = filter.entityId
            }
            where += "EXISTS(SELECT 1 FROM hotel_audit_event_links l WHERE ${predicates.joinToString(" AND ")})"
        }
        if (!filter.search.isNullOrBlank()) {
            // Only business snapshots are searchable. Technical IDs and raw action codes are not text matches.
            // Search action codes are resolved from displayed, localized titles by the caller; tree filters remain ANDed.
            fun folded(expression: String): String =
                "trim(regexp_replace(translate(regexp_replace(normalize(lower(coalesce($expression,'')), NFD), '[̀-ͯ]', '', 'g'), 'đ', 'd'), '[[:space:]]+', ' ', 'g'))"
            val needle = folded("CAST(:search AS text)")
            val matches = mutableListOf("strpos(${folded("e.actor_name")},$needle)>0")
            matches += """EXISTS(SELECT 1 FROM hotel_audit_event_links s
                WHERE s.accommodation_id=e.accommodation_id AND s.event_id=e.id
                AND strpos(${folded("s.entity_label")},$needle)>0)"""
            // Explicit readable fields only; never inspect arbitrary payload values or identity documents.
            val fields = "'title','name','code','itemName','itemCode','serviceName','bookingCode','documentCode'"
            matches += """EXISTS(SELECT 1 FROM jsonb_each_text(e.details) d
                WHERE d.key IN ($fields) AND strpos(${folded("d.value")},$needle)>0)"""
            matches += """EXISTS(SELECT 1 FROM jsonb_each(e.changes) c
                WHERE c.key IN ($fields) AND
                (strpos(${folded("c.value->>'before'")},$needle)>0 OR strpos(${folded("c.value->>'after'")},$needle)>0))"""
            // Inventory/service snapshots keep readable item names/codes inside before/after line arrays.
            for (collection in listOf("items", "lines")) {
                for (field in listOf("itemName", "itemCode")) {
                    val snapshot = "CAST(jsonb_path_query_array(e.changes, '$.$collection.*[*].$field') AS text)"
                    matches += "strpos(${folded(snapshot)},$needle)>0"
                }
            }
            if (filter.searchActions.isNotEmpty()) {
                matches += "e.action_code IN (:searchActions)"
                params["searchActions"] = filter.searchActions
            }
            where += matches.joinToString(" OR ", "(", ")")
            params["search"] = filter.search
        }
        if (filter.beforeTime != null && filter.beforeId != null) {
            where += "(e.occurred_at,e.id)<(:beforeTime,:beforeId)"
            params["beforeTime"] = Timestamp.from(filter.beforeTime)
            params["beforeId"] = filter.beforeId
        }
        val rows =
            jdbc.query(
                "SELECT e.* FROM hotel_audit_events e WHERE ${where.joinToString(
                    " AND ",
                )} ORDER BY e.occurred_at DESC,e.id DESC LIMIT :limit",
                params,
            ) { rs, _ -> row(rs) }
        return attachLinks(filter.accommodationId, rows)
    }

    override fun find(
        accommodationId: String,
        id: String,
    ): AuditEvent? =
        attachLinks(
            accommodationId,
            jdbc.query(
                "SELECT * FROM hotel_audit_events WHERE accommodation_id=:hotel AND id=:id",
                mapOf("hotel" to accommodationId, "id" to id),
            ) { rs, _ -> row(rs) },
        ).singleOrNull()

    override fun actions(accommodationId: String): List<String> =
        jdbc.query(
            "SELECT DISTINCT action_code FROM hotel_audit_events WHERE accommodation_id=:hotel ORDER BY action_code",
            mapOf("hotel" to accommodationId),
        ) { rs, _ -> rs.getString(1) }

    override fun actors(accommodationId: String): List<AuditActorOption> =
        jdbc.query(
            """SELECT actor_type,actor_id,actor_name FROM (
          SELECT DISTINCT ON (actor_type,actor_id) actor_type,actor_id,actor_name,occurred_at,id
          FROM hotel_audit_events WHERE accommodation_id=:hotel
          ORDER BY actor_type,actor_id,occurred_at DESC,id DESC
        ) actors ORDER BY occurred_at DESC,id DESC LIMIT 1001""",
            mapOf("hotel" to accommodationId),
        ) { rs, _ -> AuditActorOption(rs.getString("actor_type"), rs.getString("actor_id"), rs.getString("actor_name")) }

    override fun rooms(accommodationId: String): List<AuditRoomOption> =
        jdbc.query(
            """SELECT entity_id,entity_label FROM (
          SELECT DISTINCT ON (l.entity_id) l.entity_id,l.entity_label,e.occurred_at,e.id
          FROM hotel_audit_event_links l JOIN hotel_audit_events e
          ON e.accommodation_id=l.accommodation_id AND e.id=l.event_id
          WHERE l.accommodation_id=:hotel AND l.entity_type='room'
          ORDER BY l.entity_id,e.occurred_at DESC,e.id DESC
        ) rooms ORDER BY occurred_at DESC,id DESC,entity_id LIMIT 1001""",
            mapOf("hotel" to accommodationId),
        ) { rs, _ -> AuditRoomOption(rs.getString("entity_id"), rs.getString("entity_label")) }

    override fun firstRecordedAt(accommodationId: String): Instant? =
        jdbc
            .query(
                "SELECT min(recorded_at) FROM hotel_audit_events WHERE accommodation_id=:hotel",
                mapOf("hotel" to accommodationId),
            ) { rs, _ -> rs.getTimestamp(1)?.toInstant() }
            .firstOrNull()

    private fun attachLinks(
        hotel: String,
        events: List<AuditEvent>,
    ): List<AuditEvent> {
        if (events.isEmpty()) return events
        val links =
            jdbc
                .query(
                    "SELECT * FROM hotel_audit_event_links WHERE accommodation_id=:hotel AND event_id IN (:ids) ORDER BY entity_type,entity_id",
                    mapOf("hotel" to hotel, "ids" to events.map { it.id }),
                ) { rs, _ ->
                    rs.getString("event_id") to
                        AuditLink(rs.getString("entity_type"), rs.getString("entity_id"), rs.getString("entity_label"))
                }.groupBy({ it.first }, { it.second })
        return events.map { it.copy(links = links[it.id].orEmpty()) }
    }

    private fun row(rs: ResultSet) =
        AuditEvent(
            rs.getString("id"),
            rs.getString("accommodation_id"),
            rs.getString("action_code"),
            rs.getString("actor_type"),
            rs.getString("actor_id"),
            rs.getString("target_type"),
            rs.getString("target_id"),
            rs.getTimestamp("occurred_at").toInstant(),
            rs.getTimestamp("recorded_at").toInstant(),
            json.readValue(rs.getString("changes"), object : TypeReference<Map<String, Any?>>() {}),
            json.readValue(rs.getString("details"), object : TypeReference<Map<String, Any?>>() {}),
            emptyList(),
            rs.getString("reason"),
            rs.getString("deduplication_key"),
            rs.getString("correlation_id"),
            rs.getString("actor_name"),
        )
}
