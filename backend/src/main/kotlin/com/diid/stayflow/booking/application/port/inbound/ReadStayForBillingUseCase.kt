package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.StayForBillingResult

/** Trusted, tenant-scoped facts; never returns guest credentials or personal data. */
fun interface ReadStaysForBillingUseCase {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ): List<StayForBillingResult>
}

fun interface ReadStayForBillingUseCase {
    fun execute(
        accommodationId: String,
        reservationId: String,
    ): StayForBillingResult?
}
