package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Instant

/** Caller owns the room/reservation locks and transaction, for both registration and scheduled activation. */
class ReservationOccupancy(
    private val rooms: ReservationRoomOccupancy,
    private val repository: ReservationRepository,
    private val stays: ReservationPmsStayRepository,
) {
    fun apply(
        accommodationId: String,
        reservation: Reservation,
        now: Instant,
    ): Reservation {
        if (!reservation.needsOccupancy(now)) return reservation
        // Do not adopt the previous stay's occupancy before its checkout has been processed.
        if (repository.pendingCheckoutsForRoom(reservation.roomId, now).any {
                it.id != reservation.id && it.occupancyAppliedAt != null &&
                    it.expiresAt <= now
            }
        ) {
            return reservation
        }
        if (!rooms.occupy(accommodationId, reservation.roomId)) return reservation
        val applied = repository.save(reservation.applyOccupancy(now))
        stays.latest(accommodationId, reservation.roomId)?.takeIf { it.reservationId == null && it.cleaningTaskId == null }?.let {
            stays.save(it.copy(reservationId = applied.id, updatedAt = now))
        }
        return applied
    }
}
