package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.application.result.StayForBillingResult

fun interface StaysForBillingReader {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ): List<StayForBillingResult>
}

fun interface StayForBillingReader {
    fun find(
        accommodationId: String,
        reservationId: String,
    ): StayForBillingResult?
}
