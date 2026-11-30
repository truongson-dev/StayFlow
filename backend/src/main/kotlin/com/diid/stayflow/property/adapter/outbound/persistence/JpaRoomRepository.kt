package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomPersistenceMapper
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomSnapshot
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomActivePeriod
import com.diid.stayflow.property.domain.model.RoomCapacityHistory
import com.diid.stayflow.property.domain.model.RoomOutOfOrderPeriod
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import java.sql.Timestamp
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

class JpaRoomRepository(
    private val rows: SpringDataRoomRepository,
    private val mapper: RoomPersistenceMapper,
    private val em: EntityManager,
) : RoomRepository {
    override fun find(
        scope: String,
        id: String,
        lock: Boolean,
    ): Room? =
        (if (lock) rows.findLocked(scope, id) else rows.findByIdAndAccommodationId(id, scope))
            ?.also {
                if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE)
            }?.let(mapper::toDomain)

    override fun findSnapshot(
        scope: String,
        id: String,
    ): Room? =
        em
            .createQuery(
                SNAPSHOT_QUERY + " where r.accommodationId = :scope and r.id = :id",
                RoomSnapshot::class.java,
            ).setParameter("scope", scope)
            .setParameter("id", id)
            .resultList
            .firstOrNull()
            ?.let(mapper::toDomain)

    override fun findSnapshotById(id: String): Room? =
        em
            .createQuery(
                SNAPSHOT_QUERY + " where r.id = :id",
                RoomSnapshot::class.java,
            ).setParameter("id", id)
            .resultList
            .firstOrNull()
            ?.let(mapper::toDomain)

    private companion object {
        const val SNAPSHOT_QUERY =
            "select new " +
                "com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomSnapshot(r.id," +
                "r.accommodationId,r.code,r.name,r.roomTypeId,r.floorId,r.roomStatusId,r.isActive," +
                "r.createdAt,r.updatedAt,r.statusGeneration) from RoomJpaEntity r"
    }

    override fun list(
        scope: String,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ) = rows.listScoped(scope, active, PropertyOffsetPage(offset, limit)).map(mapper::toDomain)

    override fun findById(id: String) = rows.findById(id).orElse(null)?.let(mapper::toDomain)

    override fun hasActiveFloorReference(
        scope: String,
        id: String,
    ) = rows.existsByAccommodationIdAndFloorIdAndIsActiveTrue(scope, id)

    override fun hasActiveRoomTypeReference(
        scope: String,
        id: String,
    ) = rows.existsByAccommodationIdAndRoomTypeIdAndIsActiveTrue(scope, id)

    override fun hasActiveRoomStatusReference(
        scope: String,
        id: String,
    ) = rows.existsByAccommodationIdAndRoomStatusIdAndIsActiveTrue(scope, id)

    override fun save(resource: Room): Room {
        val newlyCreated = !rows.existsById(resource.id)
        val saved = mapper.toDomain(rows.saveAndFlush(mapper.toEntity(resource)))
        trackCapacity(saved, newlyCreated)
        trackOutOfOrder(saved)
        return saved
    }

    /** Every catalog write preserves activation transitions; unrelated edits do not open duplicate periods. */
    private fun trackCapacity(
        room: Room,
        newlyCreated: Boolean,
    ) {
        em
            .createNativeQuery(
                "INSERT INTO room_capacity_history_coverage(room_id, accommodation_id, known_from) VALUES (?1, ?2, ?3) " +
                    "ON CONFLICT (room_id) DO NOTHING",
            ).setParameter(
                1,
                room.id,
            ).setParameter(
                2,
                room.accommodationId,
            ).setParameter(3, Timestamp.from(if (newlyCreated) room.createdAt else room.updatedAt))
            .executeUpdate()
        if (room.isActive) {
            em
                .createNativeQuery(
                    "INSERT INTO room_active_periods(id, accommodation_id, room_id, started_at) VALUES (?1, ?2, ?3, ?4) " +
                        "ON CONFLICT (room_id) WHERE ended_at IS NULL DO NOTHING",
                ).setParameter(1, UUID.randomUUID().toString())
                .setParameter(2, room.accommodationId)
                .setParameter(3, room.id)
                .setParameter(4, Timestamp.from(room.updatedAt))
                .executeUpdate()
        } else {
            em
                .createNativeQuery(
                    "UPDATE room_active_periods SET ended_at=greatest(?3,started_at) " +
                        "WHERE accommodation_id=?1 AND room_id=?2 AND ended_at IS NULL",
                ).setParameter(
                    1,
                    room.accommodationId,
                ).setParameter(2, room.id)
                .setParameter(3, Timestamp.from(room.updatedAt))
                .executeUpdate()
        }
    }

    override fun capacityHistory(scope: String): Map<String, RoomCapacityHistory> {
        val periods =
            em
                .createNativeQuery(
                    "SELECT room_id, started_at, ended_at FROM room_active_periods WHERE accommodation_id=?1 " +
                        "ORDER BY room_id,started_at,id",
                ).setParameter(1, scope)
                .resultList
                .map { row ->
                    val values = row as Array<*>
                    values[0] as String to RoomActivePeriod(requireNotNull(instant(values[1])), instant(values[2]))
                }.groupBy({ it.first }, { it.second })
        return em
            .createNativeQuery("SELECT room_id,known_from FROM room_capacity_history_coverage WHERE accommodation_id=?1")
            .setParameter(1, scope)
            .resultList
            .associate { row ->
                val values = row as Array<*>
                val id = values[0] as String
                id to RoomCapacityHistory(requireNotNull(instant(values[1])), periods[id].orEmpty())
            }
    }

    /**
     * B57: every room write passes here, so the room's out-of-order period follows its status: entering MAINTENANCE
     * opens one (at most one stays open per room), leaving it closes the open one.
     */
    private fun trackOutOfOrder(room: Room) {
        val maintenance =
            em
                .createNativeQuery(
                    "select count(*) from room_statuses where id = ?1 and accommodation_id = ?2 and code = 'MAINTENANCE'",
                ).setParameter(1, room.roomStatusId)
                .setParameter(2, room.accommodationId)
                .singleResult
                .let { (it as Number).toLong() > 0 }
        val statement =
            if (maintenance) {
                em
                    .createNativeQuery(
                        "insert into room_out_of_order_periods(id, accommodation_id, room_id, started_at) values (?1, ?2, ?3, ?4) " +
                            "on conflict (room_id) where ended_at is null do nothing",
                    ).setParameter(1, UUID.randomUUID().toString())
                    .setParameter(2, room.accommodationId)
                    .setParameter(3, room.id)
                    .setParameter(4, Timestamp.from(room.updatedAt))
            } else {
                em
                    .createNativeQuery(
                        "update room_out_of_order_periods set ended_at = greatest(?3, started_at) " +
                            "where accommodation_id = ?1 and room_id = ?2 and ended_at is null",
                    ).setParameter(1, room.accommodationId)
                    .setParameter(2, room.id)
                    .setParameter(3, Timestamp.from(room.updatedAt))
            }
        statement.executeUpdate()
    }

    override fun outOfOrderPeriods(
        scope: String,
        from: Instant,
        until: Instant,
    ): List<RoomOutOfOrderPeriod> =
        em
            .createNativeQuery(
                "select room_id, started_at, ended_at from room_out_of_order_periods " +
                    "where accommodation_id = ?1 and started_at < ?3 and (ended_at is null or ended_at > ?2) order by room_id, started_at",
            ).setParameter(1, scope)
            .setParameter(2, Timestamp.from(from))
            .setParameter(3, Timestamp.from(until))
            .resultList
            .map { row ->
                val columns = row as Array<*>
                RoomOutOfOrderPeriod(columns[0] as String, instant(columns[1])!!, instant(columns[2]))
            }

    private fun instant(value: Any?): Instant? =
        when (value) {
            null -> null
            is Instant -> value
            is Timestamp -> value.toInstant()
            is OffsetDateTime -> value.toInstant()
            else -> error("Unexpected timestamp ${value::class}")
        }
}
