package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository

/** A stay account does not need a booking. A pre-arrival folio still reads the booking's deposit policy. */
class FolioAccounts(
    private val members: ReservationFolioRepository,
    private val stays: BillingStays,
    private val bookings: BillingBookings,
) {
    fun read(folio: Folio): BillingAccount {
        val linked =
            members.members(folio.accommodationId, folio.id).map { it.reservationId }.distinct().map {
                stays.find(folio.accommodationId, it) ?: missing("Reservation not found")
            }
        val admitted = linked.filter { it.code != null }
        if (admitted.isEmpty() && folio.bookingId != null) {
            return bookings.find(folio.accommodationId, folio.bookingId) ?: missing("Booking not found")
        }
        val active = admitted.firstOrNull { it.status == "IN_HOUSE" }
        val code = active?.code ?: admitted.firstOrNull()?.code ?: missing("Reservation not found")
        val channel = linked.mapNotNull { it.channel }.distinct().singleOrNull()
        return BillingAccount(
            folio.id,
            code,
            if (active != null) BillingAccountStatus.CHECKED_IN else BillingAccountStatus.CHECKED_OUT,
            channel,
            folio.bookingId,
            settleAfterDeparture = true,
        )
    }
}
