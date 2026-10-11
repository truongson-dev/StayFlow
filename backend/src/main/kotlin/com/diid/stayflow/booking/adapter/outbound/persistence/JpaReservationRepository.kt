package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.adapter.outbound.persistence.entity.ReservationJpaEntity
import com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationPersistenceMapper
import com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationSnapshot
import com.diid.stayflow.booking.domain.exception.ReservationCodeCollision
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationActivationCandidate
import com.diid.stayflow.booking.domain.model.ReservationCheckoutCandidate
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import org.hibernate.exception.ConstraintViolationException
import org.springframework.dao.DataIntegrityViolationException
import java.time.Clock
import java.time.Instant

class JpaReservationRepository(
    private val rows: SpringDataReservationRepository,
    private val mapper: ReservationPersistenceMapper,
    private val entities: EntityManager,
    private val clock: Clock,
) : ReservationRepository {
    override fun find(
        id: String,
        lock: Boolean,
    ): Reservation? =
        (if (lock) rows.findLocked(id) else rows.findById(id).orElse(null))
            ?.also { if (lock) entities.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)

    override fun findByCode(
        accommodationId: String,
        code: String,
    ) = rows.findByAccommodationIdAndCode(accommodationId, code)?.let(mapper::toDomain)

    override fun findSnapshot(id: String): Reservation? =
        entities
            .createQuery(
                "select new " +
                    "com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationSnaps" +
                    "hot(r.id, r.roomId, r.expiresAt, r.startsAt, r.occupancyAppliedAt, r.code, " +
                    "r.accommodationId, r.kind, r.checkoutFinalizedAt) from ReservationJpaEntity r where r.id = " +
                    ":id",
                ReservationSnapshot::class.java,
            ).setParameter("id", id)
            .resultList
            .firstOrNull()
            ?.let(mapper::toDomain)

    override fun findLatestForRooms(
        roomIds: List<String>,
        now: Instant,
    ) = rows.findLatestForRooms(roomIds, now).map(mapper::toDomain)

    override fun hasOverlap(
        roomId: String,
        startsAt: Instant?,
        expiresAt: Instant,
        excludingId: String?,
    ): Boolean {
        val start = if (startsAt == null) "" else " and r.expiresAt > :start"
        val exclusion = if (excludingId == null) "" else " and r.id <> :excluded"
        val query =
            entities
                .createQuery(
                    "select count(r) from ReservationJpaEntity r where r.roomId = :room" + start + exclusion +
                        " and (r.startsAt is null or (r.startsAt < :end and r.startsAt < r.expiresAt))",
                    java.lang.Long::class.java,
                ).setParameter("room", roomId)
                .setParameter("end", expiresAt)
        if (startsAt != null) query.setParameter("start", startsAt)
        if (excludingId != null) query.setParameter("excluded", excludingId)
        return query.singleResult.toLong() > 0
    }

    override fun overlapping(
        accommodationId: String,
        roomIds: Set<String>,
        from: Instant,
        to: Instant,
    ): List<Reservation> {
        val rooms = if (roomIds.isEmpty()) "" else " and r.roomId in :rooms"
        val query =
            entities
                .createQuery(
                    "select r from ReservationJpaEntity r where r.accommodationId = :scope" + rooms +
                        " and r.expiresAt > :start and (r.startsAt is null or (r.startsAt < :end and r.startsAt < r.expiresAt))" +
                        " order by r.roomId, r.expiresAt, r.id",
                    ReservationJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
                .setParameter("start", from)
                .setParameter("end", to)
        if (roomIds.isNotEmpty()) query.setParameter("rooms", roomIds)
        return query.resultList.map(mapper::toDomain)
    }

    override fun activationCandidates(
        now: Instant,
        after: ReservationActivationCandidate?,
        limit: Int,
    ): List<ReservationActivationCandidate> {
        val cursor = if (after == null) "" else " and (r.startsAt > :afterTime or (r.startsAt = :afterTime and r.id > :afterId))"
        val query =
            entities
                .createQuery(
                    "select r from ReservationJpaEntity r where r.occupancyAppliedAt is null and " +
                        "r.startsAt <= :now and r.expiresAt > :now" +
                        cursor +
                        " order by r.startsAt, r.id",
                    ReservationJpaEntity::class.java,
                ).setParameter("now", now)
                .setMaxResults(limit)
        if (after != null) query.setParameter("afterTime", after.startsAt).setParameter("afterId", after.id)
        return query.resultList.map { ReservationActivationCandidate(it.id, it.roomId, requireNotNull(it.startsAt)) }
    }

    override fun checkoutCandidates(
        now: Instant,
        after: ReservationCheckoutCandidate?,
        limit: Int,
    ): List<ReservationCheckoutCandidate> {
        val cursor = if (after == null) "" else " and (r.expiresAt > :afterTime or (r.expiresAt = :afterTime and r.id > :afterId))"
        val query =
            entities
                .createQuery(
                    "select r from ReservationJpaEntity r where r.checkoutFinalizedAt is null and r.expiresAt <= :now " +
                        "and r.kind in :kinds" + cursor + " order by r.expiresAt, r.id",
                    ReservationJpaEntity::class.java,
                ).setParameter("now", now)
                .setParameter("kinds", StayKind.entries.filter { it.endsAtExpiry })
                .setMaxResults(limit)
        if (after != null) query.setParameter("afterTime", after.expiresAt).setParameter("afterId", after.id)
        return query.resultList.map { ReservationCheckoutCandidate(it.id, it.accommodationId, it.expiresAt) }
    }

    override fun pendingCheckoutsForRoom(
        roomId: String,
        now: Instant,
    ): List<Reservation> =
        entities
            .createQuery(
                "select r from ReservationJpaEntity r where r.roomId = :room and " +
                    "r.checkoutFinalizedAt is null and r.startsAt <= :now and r.startsAt < r.expiresAt " +
                    "order by r.startsAt, r.id",
                ReservationJpaEntity::class.java,
            ).setParameter("room", roomId)
            .setParameter("now", now)
            .resultList
            .map(mapper::toDomain)

    override fun hasLaterOccupancy(reservation: Reservation): Boolean =
        entities
            .createQuery(
                "select count(r) from ReservationJpaEntity r where r.roomId = :room and r.id <> :id " +
                    "and r.occupancyAppliedAt is not null and r.startsAt > :start",
                java.lang.Long::class.java,
            ).setParameter("room", reservation.roomId)
            .setParameter("id", reservation.id)
            .setParameter(
                "start",
                reservation.startsAt ?: reservation.expiresAt,
            ).singleResult
            .toLong() >
            0

    override fun save(reservation: Reservation): Reservation =
        try {
            // A pending booking reservation already exists; activate that row without creating a second stay. A stay
            // without a booking takes its status from its checkout (Reservation.status); a booking's room keeps the
            // status its booking writes.
            val changed =
                entities
                    .createNativeQuery(
                        "UPDATE reservations SET room_id = :room, code = :code, expires_at = :expiry, starts_at = :start, " +
                            "occupancy_applied_at = :occupied, checkout_finalized_at = :closed, " +
                            "status = COALESCE(CAST(:status AS text), status), checked_out_at = CASE " +
                            "WHEN CAST(:status AS text) IS NULL THEN checked_out_at WHEN CAST(:status AS text) = 'IN_HOUSE' THEN NULL " +
                            "ELSE COALESCE(checked_out_at, CAST(:closed AS timestamptz)) END, " +
                            "updated_at = :observed WHERE id = :id AND accommodation_id = :scope",
                    ).setParameter("room", reservation.roomId)
                    .setParameter("code", reservation.code)
                    .setParameter("expiry", reservation.expiresAt)
                    .setParameter("start", reservation.startsAt)
                    .setParameter("occupied", reservation.occupancyAppliedAt)
                    .setParameter("closed", reservation.checkoutFinalizedAt)
                    .setParameter("status", reservation.status?.name)
                    .setParameter("observed", clock.instant())
                    .setParameter("id", reservation.id)
                    .setParameter("scope", reservation.accommodationId)
                    .executeUpdate()
            if (changed == 0) {
                val created = clock.instant()
                rows.saveAndFlush(
                    mapper.toEntity(reservation).also {
                        it.createdAt = created
                        it.updatedAt = created
                    },
                )
            }
            entities.find(ReservationJpaEntity::class.java, reservation.id)?.let { entities.refresh(it) }
            reservation
        } catch (failure: DataIntegrityViolationException) {
            val constraint =
                generateSequence<Throwable>(failure) {
                    it.cause
                }.filterIsInstance<ConstraintViolationException>().firstOrNull()?.constraintName
            if (constraint == "reservations_accommodation_code_uq") throw ReservationCodeCollision(failure)
            throw failure
        }

    override fun hasActiveForRoom(
        roomId: String,
        now: Instant,
    ) = rows.existsByRoomIdAndExpiresAtAfter(roomId, now)
}
