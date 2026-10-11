package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingPendingServices
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository

/** Account closure is decided under its row lock, independently of the lifecycle of its commercial origin. */
class FolioClosure(
    private val members: ReservationFolioRepository,
    private val stays: BillingStays,
    private val services: BillingPendingServices,
) {
    /**
     * A folio closes once no room stays on it and it is settled. A booking's departure or cancellation finishes its own
     * rows after this call, so it names [departingBookingId]. Auto-close after a valid money write names none, whichever
     * room the money is labelled to, and passes rejectUnsettled=false: readiness must not undo an accepted payment or
     * fee adjustment.
     */
    fun canClose(
        state: FolioState,
        departingBookingId: String? = null,
        rejectUnsettled: Boolean = true,
    ): Boolean {
        val accommodationId = state.folio.accommodationId
        val covers = members.members(accommodationId, state.folio.id)
        val linked = covers.map { it.reservationId }.distinct().map { stays.find(accommodationId, it) ?: missing("Reservation not found") }
        if (linked.any { it.status in STAYING && (departingBookingId == null || it.bookingId != departingBookingId) }) {
            return false
        }
        if (linked.isNotEmpty() && state.balance.balance != 0L) return unsettled(linked.singleOrNull()?.id, rejectUnsettled)
        val effects =
            services.read(
                accommodationId,
                covers.filter { it.kind == MoneyKind.SERVICE }.map { it.reservationId }.toSet(),
                linked.mapNotNull { it.bookingId }.toSet() + listOfNotNull(state.folio.bookingId),
            )
        if (!rejectUnsettled && (effects.openOrderCodes.isNotEmpty() || effects.pendingCashAmount != 0L)) return false
        if (effects.openOrderCodes.isNotEmpty()) {
            conflict(
                "Deliver or cancel the account's open service orders before closing it",
                "BILLING_FOLIO_OPEN_SERVICE_ORDERS",
                mapOf("count" to effects.openOrderCodes.size, "orderCodes" to effects.openOrderCodes.joinToString(", ")),
            )
        }
        if (effects.pendingCashAmount != 0L) {
            conflict(
                "Receive the service cash still held before closing the account",
                "BILLING_FOLIO_SERVICE_CASH_PENDING",
            )
        }
        return true
    }

    /** Read before any lock: two rooms departing together must not each wait on the other's folio. */
    fun groupGone(folios: List<Folio>): Boolean {
        val accommodationId = folios.firstOrNull()?.accommodationId ?: return false
        val rooms = members.membersForFolios(accommodationId, folios.map { it.id }.toSet()).map { it.reservationId }.distinct()
        return rooms.none { stays.find(accommodationId, it)?.status in STAYING }
    }

    /**
     * A room given up in a group that pays separately leaves a folio nobody departs from. Once the group is gone it closes
     * if it came out even; money left either way keeps it open, as after a cancellation.
     */
    fun settledLeftover(state: FolioState): Boolean =
        state.folio.status == FolioStatus.OPEN && state.balance.balance == 0L && canClose(state, rejectUnsettled = false)

    private fun unsettled(
        reservationId: String?,
        reject: Boolean,
    ): Boolean {
        if (!reject) return false
        conflict(
            "Settle or refund this account before departure or account closure",
            "BILLING_RESERVATION_UNSETTLED",
            reservationId?.let { mapOf("reservationId" to it) }.orEmpty(),
        )
    }

    private companion object {
        val STAYING = setOf("PENDING", "IN_HOUSE")
    }
}
