package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadBookingAttentionFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.result.BookingAttentionFactResult
import com.diid.stayflow.booking.domain.model.BookingAttentionClaim
import com.diid.stayflow.booking.domain.model.BookingAttentionStates
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

class ReadBookingAttentionFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val reservations: ReservationReportingReader,
) : ReadBookingAttentionFactsUseCase {
    override fun execute(accommodationId: String): List<BookingAttentionFactResult> =
        bookingOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                val today = scope.accommodation.today(scope.now)
                val booked =
                    bookings
                        .attentionClaims(
                            scope.id,
                            scope.accommodation.startOf(today),
                            scope.accommodation.startOf(today.plusDays(1)),
                            scope.now,
                        ).mapNotNull { claim ->
                            BookingAttentionStates.of(claim, scope.accommodation, scope.now)?.let { state ->
                                BookingAttentionFactResult(state.name, claim.roomId == null)
                            }
                        }
                val desk =
                    reservations.inHouseAt(scope.id, scope.now).mapNotNull { stay ->
                        BookingAttentionStates
                            .of(
                                BookingAttentionClaim(stay.id, stay.roomId, stay.checkInAt, stay.checkOutAt, inHouse = true),
                                scope.accommodation,
                                scope.now,
                            )?.let { state -> BookingAttentionFactResult(state.name, unassigned = false) }
                    }
                booked + desk
            }
        }
}
