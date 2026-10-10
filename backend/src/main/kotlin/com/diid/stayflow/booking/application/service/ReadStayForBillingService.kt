package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.booking.application.port.outbound.StayForBillingReader

class ReadStayForBillingService(
    private val stays: StayForBillingReader,
) : ReadStayForBillingUseCase {
    override fun execute(
        accommodationId: String,
        reservationId: String,
    ) = stays.find(accommodationId, reservationId)
}
