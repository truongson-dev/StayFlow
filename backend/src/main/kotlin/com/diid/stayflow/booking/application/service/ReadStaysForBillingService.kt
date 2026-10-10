package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadStaysForBillingUseCase
import com.diid.stayflow.booking.application.port.outbound.StaysForBillingReader

class ReadStaysForBillingService(
    private val stays: StaysForBillingReader,
) : ReadStaysForBillingUseCase {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ) = stays.read(accommodationId, reservationIds)
}
