package com.diid.stayflow.property.adapter.outbound.persistence

import com.diid.stayflow.property.application.port.outbound.PropertyRoomStatusHistory
import com.diid.stayflow.property.application.port.outbound.RoomStatusChangeFact
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.util.UUID

class JdbcRoomStatusHistory(
    private val jdbc: JdbcTemplate,
) : PropertyRoomStatusHistory {
    override fun append(fact: RoomStatusChangeFact) {
        jdbc.update(
            "insert into room_status_changes(id,accommodation_id,room_id,from_status_id,to_status_id," +
                "actor_type,actor_id,reason,occurred_at) " +
                "values (?,?,?,?,?,?,?,?,?)",
            UUID.randomUUID().toString(),
            fact.accommodationId,
            fact.roomId,
            fact.fromStatusId,
            fact.toStatusId,
            fact.actor.kind.name,
            fact.actor.id,
            fact.reason,
            Timestamp.from(fact.occurredAt),
        )
    }
}
