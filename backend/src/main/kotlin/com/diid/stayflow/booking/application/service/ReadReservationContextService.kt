package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadReservationContextUseCase
import com.diid.stayflow.booking.application.query.ReservationContextQuery
import com.diid.stayflow.booking.application.result.ReservationContextResult
import com.diid.stayflow.booking.domain.model.StayKind

class ReadReservationContextService(
    private val access: BookingAccess,
) : ReadReservationContextUseCase {
    override fun execute(query: ReservationContextQuery): ReservationContextResult =
        bookingOperation {
            val scope =
                access.requireAny(
                    query.accommodationId,
                    BookingPermission.BOOKING_READ,
                    "reservation.reservation.read",
                    BookingPermission.STAY_CHECK_IN,
                    BookingPermission.STAY_CHECK_OUT,
                )
            val arrival = StayKind.deskArrival(scope.accommodation.native)
            ReservationContextResult(
                scope.accommodation.native,
                scope.accommodation.zone.id,
                arrival.arrivalRoomStatuses,
                arrival.arrivalRatePlans.map { it.name },
            )
        }
}
