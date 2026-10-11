package com.diid.stayflow.reporting.adapter.outbound.crosscontext

/** Native stay keys carry their kind; a Reservation ID is never passed off as a Booking ID. */
internal fun revenueAccountKey(
    bookingId: String?,
    reservationId: String?,
): String = bookingId ?: "reservation:${requireNotNull(reservationId)}"

internal fun reservationAccountId(accountId: String): String? =
    accountId
        .takeIf {
            it.startsWith("reservation:")
        }?.removePrefix("reservation:")
