package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadStayReferencesUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.StayReferencesResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository

class ReadStayReferencesService(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
    private val reservations: ManagedReservationRepository,
) : ReadStayReferencesUseCase {
    override fun execute(
        accommodationId: String,
        bookingIds: Collection<String>,
        reservationIds: Collection<String>,
    ): StayReferencesResult =
        bookingOperation {
            if (accommodationId.isBlank()) invalidField("accommodationId", "Accommodation is required")
            work.execute {
                StayReferencesResult(
                    bookings.codes(accommodationId, bookingIds),
                    reservations.codes(accommodationId, reservationIds),
                )
            }
        }
}
