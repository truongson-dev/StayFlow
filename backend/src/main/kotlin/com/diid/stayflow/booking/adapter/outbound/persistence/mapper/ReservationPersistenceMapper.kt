package com.diid.stayflow.booking.adapter.outbound.persistence.mapper

import com.diid.stayflow.booking.adapter.outbound.persistence.entity.ReservationJpaEntity
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.StayKind
import java.time.Instant

/** Fresh scalar storage view, never a managed persistence entity. */
data class ReservationSnapshot(
    val id: String,
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant? = null,
    val occupancyAppliedAt: Instant?,
    val code: String,
    val accommodationId: String,
    val kind: StayKind,
    val checkoutFinalizedAt: Instant? = null,
)

class ReservationPersistenceMapper {
    fun toDomain(row: ReservationJpaEntity): Reservation =
        toDomain(
            ReservationSnapshot(
                row.id,
                row.roomId,
                row.expiresAt,
                row.startsAt,
                row.occupancyAppliedAt,
                row.code,
                row.accommodationId,
                row.kind,
                row.checkoutFinalizedAt,
            ),
        )

    fun toDomain(row: ReservationSnapshot): Reservation =
        Reservation.rehydrate(
            row.id,
            row.roomId,
            row.expiresAt,
            row.startsAt,
            row.occupancyAppliedAt,
            row.code,
            row.accommodationId,
            row.kind,
            row.checkoutFinalizedAt,
        )

    fun toEntity(value: Reservation) =
        ReservationJpaEntity(
            id = value.id,
            roomId = value.roomId,
            code = value.code,
            accommodationId = value.accommodationId,
            expiresAt = value.expiresAt,
            startsAt = value.startsAt,
            occupancyAppliedAt = value.occupancyAppliedAt,
            checkoutFinalizedAt = value.checkoutFinalizedAt,
            kind = value.kind,
        )
}
