package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.adapter.outbound.persistence.entity.ReservationPmsStayJpaEntity
import com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationPmsStayPersistenceMapper
import com.diid.stayflow.booking.domain.model.ReservationPmsStay
import com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

/** Callers serialize room observations with the accommodation/room locks before this repository. */
class JpaReservationPmsStayRepository(
    private val entities: EntityManager,
    private val mapper: ReservationPmsStayPersistenceMapper,
) : ReservationPmsStayRepository {
    override fun find(
        accommodationId: String,
        accountId: String,
        roomStayId: String,
        roomId: String,
    ) = entities
        .createQuery(
            "select s from ReservationPmsStayJpaEntity s where s.accommodationId = :scope and " +
                "s.pmsAccountId = :account and s.pmsRoomStayId = :stay and s.roomId = :room",
            ReservationPmsStayJpaEntity::class.java,
        ).setParameter(
            "scope",
            accommodationId,
        ).setParameter(
            "account",
            accountId,
        ).setParameter(
            "stay",
            roomStayId,
        ).setParameter("room", roomId)
        .setLockMode(LockModeType.PESSIMISTIC_WRITE)
        .resultList
        .firstOrNull()
        ?.let(mapper::toDomain)

    override fun latest(
        accommodationId: String,
        roomId: String,
    ) = entities
        .createQuery(
            "select s from ReservationPmsStayJpaEntity s where s.accommodationId = :scope and " +
                "s.roomId = :room order by s.updatedAt desc, s.id desc",
            ReservationPmsStayJpaEntity::class.java,
        ).setParameter(
            "scope",
            accommodationId,
        ).setParameter(
            "room",
            roomId,
        ).setMaxResults(1)
        .setLockMode(LockModeType.PESSIMISTIC_WRITE)
        .resultList
        .firstOrNull()
        ?.let(mapper::toDomain)

    override fun forReservation(reservationId: String) =
        entities
            .createQuery(
                "select s from ReservationPmsStayJpaEntity s where s.reservationId = :reservation",
                ReservationPmsStayJpaEntity::class.java,
            ).setParameter("reservation", reservationId)
            .setLockMode(LockModeType.PESSIMISTIC_WRITE)
            .resultList
            .map(mapper::toDomain)

    override fun save(stay: ReservationPmsStay): ReservationPmsStay {
        val row = entities.merge(mapper.toEntity(stay))
        entities.flush()
        return mapper.toDomain(row)
    }
}
