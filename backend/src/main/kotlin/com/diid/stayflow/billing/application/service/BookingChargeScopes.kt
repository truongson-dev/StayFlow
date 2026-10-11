package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.domain.service.BookingChargeProvenance

/** Read actual stay provenance through Booking's public contract; legacy unknown source refs remain explicit. */
class BookingChargeScopes(
    private val stays: BillingStays,
) {
    fun read(
        state: FolioState,
        bookingId: String,
        extraReservationIds: Set<String> = emptySet(),
    ): BookingChargeProvenance = read(listOf(state), bookingId, extraReservationIds)

    fun read(
        states: List<FolioState>,
        bookingId: String,
        extraReservationIds: Set<String> = emptySet(),
    ): BookingChargeProvenance {
        val accommodationId = states.first().folio.accommodationId
        val references =
            states
                .flatMap { it.charges }
                .flatMap { listOfNotNull(it.originReservationId, BookingChargeProvenance.reservationRef(it)) }
                .toSet() + extraReservationIds
        val foreign =
            references
                .filter { id ->
                    stays.find(accommodationId, id)?.let { it.bookingId != bookingId } == true
                }.toSet()
        return BookingChargeProvenance(bookingId, foreign)
    }
}
