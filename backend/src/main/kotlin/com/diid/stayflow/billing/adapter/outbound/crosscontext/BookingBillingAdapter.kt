package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase

class BookingBillingAdapter(
    private val bookings: ReadBookingForBillingUseCase,
) : BillingBookings {
    override fun find(
        accommodationId: String,
        bookingId: String,
    ): BillingAccount? =
        billingContext {
            bookings.execute(accommodationId, bookingId)?.let {
                BillingAccount(it.id, it.code, BillingAccountStatus.valueOf(it.status), CHANNELS[it.source])
            }
        }

    private companion object {
        /** The OTA that collects from the guest on an OTA_COLLECT payment, by booking source. */
        val CHANNELS = mapOf("AGODA" to "Agoda", "BOOKING_COM" to "Booking.com", "OTA_OTHER" to "OTA")
    }
}
