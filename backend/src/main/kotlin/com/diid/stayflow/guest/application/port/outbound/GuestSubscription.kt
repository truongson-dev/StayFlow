package com.diid.stayflow.guest.application.port.outbound

/** Requires an assigned plan for guest-facing hotel operations; does not grant staff permissions. */
fun interface GuestSubscription {
    fun requireAssigned(accommodationId: String)
}
