package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ScheduleStayoverHousekeepingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingCandidates
import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingTasks
import com.diid.stayflow.booking.application.port.outbound.HousekeepingStay
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository

/** Booking -> reservation -> task locks match checkout and room move; snapshots never authorize a new visit. */
class ScheduleStayoverHousekeepingService(
    private val runner: BookingJobRunner,
    private val candidates: BookingHousekeepingCandidates,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val reservations: ReservationRepository,
    private val tasks: BookingHousekeepingTasks,
) : ScheduleStayoverHousekeepingUseCase {
    override fun execute(): Int =
        runner.run("stayover-housekeeping", candidates::scan) { candidate ->
            val scope = access.system(candidate.accommodationId, write = false)
            if (!scope.accommodation.native) return@run false
            val booking = bookings.find(scope.id, candidate.id, lock = true) ?: return@run false
            if (booking.status != BookingStatus.CHECKED_IN || !booking.checkOutAt.isAfter(scope.now)) return@run false
            if (bookings.findCheckout(scope.id, booking.id) != null) return@run false
            var created = false
            bookings.rooms(scope.id, listOf(booking.id)).sortedBy { it.id }.forEach { room ->
                if (room.status != BookingRoomStatus.IN_HOUSE || room.checkoutRequestedAt != null) return@forEach
                val reservationId = room.reservationId ?: return@forEach
                val stay = reservations.find(reservationId, lock = true) ?: return@forEach
                val enteredAt = stay.startsAt ?: room.checkedInAt ?: return@forEach
                if (stay.accommodationId != scope.id || stay.roomId != room.roomId || stay.checkoutFinalizedAt != null) return@forEach
                val facts =
                    HousekeepingStay(
                        scope.id,
                        stay.id,
                        stay.roomId,
                        enteredAt,
                        booking.checkOutAt,
                        scope.accommodation.zone,
                    )
                if (tasks.create(facts)) {
                    created = true
                }
            }
            created
        }
}
