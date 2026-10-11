package com.diid.stayflow.booking.adapter.outbound.persistence.mapper

import com.diid.stayflow.booking.adapter.outbound.persistence.entity.ReservationPmsStayJpaEntity
import com.diid.stayflow.booking.domain.model.ReservationPmsStay

class ReservationPmsStayPersistenceMapper {
    fun toDomain(row: ReservationPmsStayJpaEntity) =
        ReservationPmsStay(
            row.id,
            row.accommodationId,
            row.pmsAccountId,
            row.pmsBookingId,
            row.pmsRoomStayId,
            row.roomId,
            row.reservationId,
            row.cleaningTaskId,
            row.createdAt,
            row.updatedAt,
        )

    fun toEntity(stay: ReservationPmsStay) =
        ReservationPmsStayJpaEntity(
            stay.id,
            stay.accommodationId,
            stay.pmsAccountId,
            stay.pmsBookingId,
            stay.pmsRoomStayId,
            stay.roomId,
            stay.reservationId,
            stay.cleaningTaskId,
            stay.createdAt,
            stay.updatedAt,
        )
}
