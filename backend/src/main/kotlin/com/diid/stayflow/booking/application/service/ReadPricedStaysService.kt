package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadPricedStaysUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.AwaitingArrivalBookingResult
import com.diid.stayflow.booking.application.result.PricedInHouseStayResult
import com.diid.stayflow.booking.application.result.PricedStaysResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository

class ReadPricedStaysService(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
    private val reservations: ManagedReservationRepository,
) : ReadPricedStaysUseCase {
    override fun execute(accommodationId: String): PricedStaysResult =
        bookingOperation {
            if (accommodationId.isBlank()) invalidField("accommodationId", "Accommodation is required")
            work.execute {
                PricedStaysResult(
                    reservations.pricedInHouse(accommodationId).map { PricedInHouseStayResult(it.id, it.roomId, it.bookingId) },
                    bookings.awaitingArrival(accommodationId).map { AwaitingArrivalBookingResult(it.id, it.code) },
                )
            }
        }
}
