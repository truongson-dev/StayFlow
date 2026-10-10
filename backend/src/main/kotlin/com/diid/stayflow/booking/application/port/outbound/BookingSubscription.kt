package com.diid.stayflow.booking.application.port.outbound

/** Requires an assigned plan for guest-facing hotel operations; does not grant staff permissions. */
fun interface BookingSubscription {
    fun requireAssigned(accommodationId: String)
}
