package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingStayStatuses
import com.diid.stayflow.booking.application.port.inbound.ReadStaysForBillingUseCase

class BookingBillingStayStatusesAdapter(
    private val stays: ReadStaysForBillingUseCase,
) : BillingStayStatuses {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ) = billingContext { stays.read(accommodationId, reservationIds).associate { it.id to it.status } }
}
