package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.ReadStayGuestFactsUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.StayGuestFactsReader
import com.diid.stayflow.guest.application.query.StayGuestFactsQuery
import com.diid.stayflow.guest.application.result.StayGuestFactResult
import com.diid.stayflow.guest.domain.exception.invalidGuestInput

class ReadStayGuestFactsService(
    private val work: GuestUnitOfWork,
    private val reader: StayGuestFactsReader,
    private val boundary: GuestBoundary,
) : ReadStayGuestFactsUseCase {
    override fun execute(query: StayGuestFactsQuery): List<StayGuestFactResult> =
        boundary.execute {
            if (query.bookingIds.size > MAX_IDS) invalidGuestInput("bookingIds", "At most $MAX_IDS bookings can be read at once")
            if (query.reservationIds.size > MAX_IDS) {
                invalidGuestInput("reservationIds", "At most $MAX_IDS reservations can be read at once")
            }
            work.execute {
                reader.byBookings(query.accommodationId, query.bookingIds) +
                    reader.byReservations(query.accommodationId, query.reservationIds)
            }
        }

    private companion object {
        const val MAX_IDS = 500
    }
}
