package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingActorRef

/** Durable creation identity; participates in the same transaction as the booking and its voucher. */
interface BookingCreationRequests {
    fun find(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
    ): BookingCreationRecord?

    fun insert(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
        record: BookingCreationRecord,
    )
}

data class BookingCreationRecord(
    val fingerprint: String,
    val bookingId: String,
)
