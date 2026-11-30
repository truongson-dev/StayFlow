package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ReverseCheckInCommand
import com.diid.stayflow.booking.application.port.inbound.ReverseCheckInUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingEinvoices
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * CI-05 Reverse Check In of one in-house room, modelled on OPERA Cloud "Reverse Check In" (a room checked in by mistake
 * goes back to Due In, on the business date it was checked in, while nothing has been posted to it since):
 *
 * ```text
 * booking CHECKED_IN, no checkout workflow, row IN_HOUSE checked in this business date, no guest request to leave
 *   ─► no open order nor pending guest cash of the stay (checkout guards) ─► no e-invoice past its draft
 *   ─► folio (locked): nothing posted nor paid since the check-in, else FOLIO_POSTED; the early check-in surcharge off
 *   ─► the stay ends through the checkout's closer (open tasks and GUEST_QR_READY withdrawn)
 *   ─► room READY again, or DIRTY with one cleaning task (`roomStatus`)
 *   ─► the stay's people unseated ─► row PENDING in the room it holds, its stay gone (guest QR and token dead)
 *   ─► booking CONFIRMED when no other room is or was in house ─► history
 * ```
 *
 * Refusals are `BOOKING_INVALID_STATE` with `reason` `REVERSE_CLOSED` (another business date), `STAY_ENDED`,
 * `CHECKOUT_STARTED`, `CHECKOUT_REQUESTED` (the guest asked to leave), `EINVOICE_ISSUED` or `FOLIO_POSTED` (with
 * `postedCharges` and `payments`), and the checkout guards' own codes. Everything runs in one transaction under the
 * booking lock, so a refusal changes nothing.
 */
class ReverseCheckInService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val policies: BookingPolicies,
    private val guards: CheckoutGuards,
    private val einvoices: BookingEinvoices,
    private val charges: BookingStayCharges,
    private val stays: BookingStays,
    private val guests: BookingStayGuests,
    private val views: BookingViews,
) : ReverseCheckInUseCase {
    override fun execute(command: ReverseCheckInCommand): BookingDetailResult =
        bookingOperation {
            val dirty =
                when (command.roomStatus?.trim()) {
                    READY -> false
                    DIRTY -> true
                    else -> invalidField("roomStatus", "roomStatus must be READY or DIRTY")
                }
            val scope = access.require(command.accommodationId, BookingPermission.STAY_REVERSE_CHECK_IN, write = true)
            work.execute { reverse(scope, command.bookingId, command.bookingRoomId, dirty) }
            views.detail(scope, command.bookingId)
        }

    private fun reverse(
        scope: BookingScope,
        bookingId: String,
        bookingRoomId: String,
        dirty: Boolean,
    ) {
        val booking = bookings.find(scope.id, bookingId, lock = true) ?: missing()
        val rows = bookings.rooms(scope.id, listOf(booking.id))
        val row = rows.firstOrNull { it.id == bookingRoomId } ?: missing("Booking room not found")
        if (bookings.findCheckout(scope.id, booking.id) != null) refuse(booking, CHECKOUT_STARTED, row.id)
        if (row.checkoutRequestedAt != null) refuse(booking, CHECKOUT_REQUESTED, row.id)
        val next = booking.reverseCheckIn(row, rows, scope.now, scope.accommodation, policies.hold(scope.id))
        val reservationId = requireNotNull(row.reservationId) { "An in-house row has a reservation" }
        val roomId = requireNotNull(row.roomId) { "An in-house row has a room" }
        val checkedInAt = requireNotNull(row.checkedInAt) { "An in-house row has a check-in time" }
        guards.require(scope, booking.id, reservationId)
        if (einvoices.issued(scope.id, booking.id)) refuse(booking, EINVOICE_ISSUED, row.id)
        val folio = charges.reverseCheckIn(scope.id, booking.id, row.id, checkedInAt, scope.actor)
        if (folio.blocked) {
            refuse(booking, FOLIO_POSTED, row.id, mapOf("postedCharges" to folio.postedCharges, "payments" to folio.payments))
        }
        val actor = scope.actor ?: error("Reversing a check-in requires an actor")
        val withdrawn = stays.reverse(scope.id, reservationId, dirty, actor)
        guests.release(scope.id, reservationId)
        val reversed = row.reverseCheckIn(scope.now)
        bookings.updateRoom(reversed)
        bookings.releaseStay(next.releasedStay(reversed))
        desk.save(next)
        if (next.folioLockedAt == null) charges.mergeFolios(scope.id, booking.id)
        desk.record(
            scope,
            next,
            BookingHistoryAction.ROOM_CHECK_IN_REVERSED,
            mapOf(
                "bookingRoomId" to row.id,
                "roomId" to roomId,
                "reservationId" to reservationId,
                "roomStatus" to if (dirty) DIRTY else READY,
                "from" to booking.status.name,
                "to" to next.status.name,
                "tasksWithdrawn" to withdrawn,
            ) + (if (folio.reversedEarlyCheckIn > 0) mapOf("earlyCheckInSurcharge" to folio.reversedEarlyCheckIn) else emptyMap()),
        )
    }

    private fun refuse(
        booking: Booking,
        reason: String,
        bookingRoomId: String,
        extra: Map<String, Any> = emptyMap(),
    ): Nothing =
        conflict(
            "This check-in can no longer be reversed",
            "BOOKING_INVALID_STATE",
            mapOf("status" to booking.status.name, "reason" to reason, "bookingRoomId" to bookingRoomId) + extra,
        )

    private companion object {
        const val CHECKOUT_STARTED = "CHECKOUT_STARTED"
        const val CHECKOUT_REQUESTED = "CHECKOUT_REQUESTED"
        const val READY = "READY"
        const val DIRTY = "DIRTY"
        const val EINVOICE_ISSUED = "EINVOICE_ISSUED"
        const val FOLIO_POSTED = "FOLIO_POSTED"
    }
}
