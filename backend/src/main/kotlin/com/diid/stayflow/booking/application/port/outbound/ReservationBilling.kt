package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingActorRef

/** Stay financial operations join the reception transaction. Booking is optional provenance. */
interface ReservationBilling {
    fun replaceCheckoutExtras(
        accommodationId: String,
        reservationId: String,
        extras: List<CheckoutExtra>,
        actor: BookingActorRef,
    )

    fun checkoutSettlements(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ): CheckoutSettlements

    fun settlement(
        accommodationId: String,
        reservationId: String,
    ): ReservationSettlement

    fun finish(
        accommodationId: String,
        reservationId: String,
    )

    /** The group's last room was given up, so nobody departs: its folios that came out even close all the same. */
    fun finishGroup(
        accommodationId: String,
        bookingId: String,
    )

    fun open(
        accommodationId: String,
        reservationId: String,
        sharedFolioId: String?,
    ): String

    fun roomCharge(
        accommodationId: String,
        reservationId: String,
        description: String,
        amount: Long,
        actor: BookingActorRef,
    )

    fun requireSettled(
        accommodationId: String,
        reservationId: String,
    )

    fun surcharge(
        accommodationId: String,
        reservationId: String,
        amount: Long,
        early: Boolean,
        actor: BookingActorRef,
    )
}

data class ReservationSettlement(
    val folioId: String,
    val balance: Long,
    val mustSettle: Boolean,
    val reservationId: String?,
) {
    val paymentRequired get() = mustSettle && balance > 0
}

data class CheckoutSettlements(
    val reservations: Map<String, ReservationSettlement>,
    val bookingBalances: Map<String, Long>,
)
