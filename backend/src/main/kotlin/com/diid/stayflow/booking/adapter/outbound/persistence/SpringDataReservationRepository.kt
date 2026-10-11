package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.adapter.outbound.persistence.entity.ReservationJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.Instant

interface SpringDataReservationRepository : JpaRepository<ReservationJpaEntity, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select reservation from ReservationJpaEntity reservation where reservation.id = :id")
    fun findLocked(
        @Param("id") id: String,
    ): ReservationJpaEntity?

    // Current stay, then nearest scheduled arrival, then ended history for occupied-room display.
    @Query(
        value =
            "select distinct on (room_id) * from reservations where code IS NOT NULL AND room_id in (:roomIds) order " +
                "by room_id, case when expires_at > :now and (starts_at is null or starts_at <= :now) " +
                "then 0 when expires_at > :now and starts_at < expires_at then 1 else 2 end, case " +
                "when expires_at > :now and starts_at > :now and starts_at < expires_at then " +
                "starts_at end asc nulls last, expires_at desc, id",
        nativeQuery = true,
    )
    fun findLatestForRooms(
        @Param("roomIds") roomIds: List<String>,
        @Param("now") now: Instant,
    ): List<ReservationJpaEntity>

    fun findByAccommodationIdAndCode(
        accommodationId: String,
        code: String,
    ): ReservationJpaEntity?

    fun existsByRoomIdAndExpiresAtAfter(
        roomId: String,
        now: Instant,
    ): Boolean
}
