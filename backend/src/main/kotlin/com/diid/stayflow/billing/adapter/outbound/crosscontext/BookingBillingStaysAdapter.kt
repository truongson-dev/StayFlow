package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingStay
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase

class BookingBillingStaysAdapter(
    private val stays: ReadStayForBillingUseCase,
) : BillingStays {
    override fun find(
        accommodationId: String,
        reservationId: String,
    ): BillingStay? =
        billingContext {
            stays.execute(accommodationId, reservationId)?.let {
                BillingStay(
                    it.id,
                    it.bookingId,
                    it.code,
                    it.status,
                    mapOf("AGODA" to "Agoda", "BOOKING_COM" to "Booking.com", "OTA_OTHER" to "OTA")[it.source],
                )
            }
        }
}
