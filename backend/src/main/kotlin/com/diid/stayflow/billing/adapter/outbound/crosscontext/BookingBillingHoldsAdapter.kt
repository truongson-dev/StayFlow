package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingHolds
import com.diid.stayflow.booking.application.port.inbound.ConfirmPaidHoldUseCase

class BookingBillingHoldsAdapter(
    private val holds: ConfirmPaidHoldUseCase,
) : BillingHolds {
    override fun confirmPaid(
        accommodationId: String,
        bookingId: String,
    ) = billingContext { holds.execute(accommodationId, bookingId) }
}
