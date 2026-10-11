package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckOutRoomCommand
import com.diid.stayflow.booking.application.port.inbound.CheckOutRoomUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutExtra
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.DepartureChange
import com.diid.stayflow.booking.domain.service.EarlyDepartureRule
import com.diid.stayflow.booking.domain.service.LateSurchargeRule

/**
 * B40 check-out of one room of a multi-room booking, as innRoad and Cloudbeds check out rooms of a group one by one:
 *
 * ```text
 * booking CHECKED_IN, no checkout workflow, row IN_HOUSE, another room still in house
 *   ─► no open order nor pending guest cash of this room's stay (B81)
 *   ─► late check-out surcharge of this room applied or waived (B74), nights settled to now and confirmed (B30)
 *   ─► reservation closed: room DIRTY + one cleaning task, guest QR ends ─► row CHECKED_OUT, its room free from now
 *   ─► folio room charges re-priced when the nights changed, the room's EXTRA lines posted ─► history room_checked_out
 * ```
 *
 * An inspection never blocks it: the desk sends a room to inspection from the room's stay checkout screen, and leaving
 * without one is the desk's choice. What the room's guests consumed or broke is posted with it ([CheckOutRoomCommand.lines], EXTRA `ROOM_CHECKOUT_EXTRA` / `bookingRoomId:n`, each with its VAT), as
 * innRoad and OPERA post a departing room's minibar and damage before it leaves; the booking checkout's own charges
 * never replace them.
 *
 * A folio another room still stays on stays open, and the last room leaves through the checkout workflow (inspection,
 * charges, payment, key, finalize), which settles and closes it; a folio of its own closes here and its draft is queued.
 * Refusals are `BOOKING_INVALID_STATE` with `reason` `CHECKOUT_STARTED` or `LAST_ROOM` (with `pendingRooms` when rooms
 * never checked in remain), the checkout guards ([CheckoutGuards]) scoped to the room's stay, and the late surcharge
 * decision ([LateSurchargeRule]) as at the booking checkout.
 */
class CheckOutRoomService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val departure: StayDeparture,
    private val guards: CheckoutGuards,
    private val charges: BookingStayCharges,
    private val billing: ReservationBilling,
    private val invoices: ReservationCheckoutInvoices,
    private val stays: BookingStays,
    private val views: BookingViews,
    private val flow: CheckoutFlow,
) : CheckOutRoomUseCase {
    override fun execute(command: CheckOutRoomCommand): BookingDetailResult =
        bookingOperation {
            val extras = CheckoutChargeLines.parse(command.lines)
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            try {
                checkOut(scope, command, extras)
            } catch (failure: BookingFailure) {
                throw unpriced(scope, failure)
            }
            views.detail(scope, command.bookingId)
        }

    private fun checkOut(
        scope: BookingScope,
        command: CheckOutRoomCommand,
        extras: List<CheckoutExtra>,
    ) = work.execute {
        val booking = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
        val next = booking.checkOutRoom(scope.now)
        if (bookings.findCheckout(scope.id, booking.id) != null) refuse(booking, CHECKOUT_STARTED, command.bookingRoomId)
        val rows = bookings.rooms(scope.id, listOf(booking.id))
        flow.requireNoReservationCheckout(scope.id, rows)
        val row = rows.firstOrNull { it.id == command.bookingRoomId } ?: missing("Booking room not found")
        row.requireInHouse()
        if (rows.none { it.id != row.id && it.status == BookingRoomStatus.IN_HOUSE }) {
            refuse(booking, LAST_ROOM, row.id, rows.count { it.status == BookingRoomStatus.PENDING })
        }
        val reservationId = requireNotNull(row.reservationId) { "An in-house row has a reservation" }
        guards.require(scope, booking.id, reservationId)
        val quotes = departure.lateQuotes(scope, booking, listOf(row))
        val late = LateSurchargeRule.decide(quotes.single().quote, command.applyLateSurcharge, access.seesFolio(scope))
        val settled = departure.settle(scope, booking, listOf(row))
        val early = DepartureChange.of(scope.accommodation.today(scope.now), settled)
        EarlyDepartureRule.require(early, command.confirmEarlyDeparture, access.seesFolio(scope))
        val overdue = departure.overdue(scope, booking, quotes)
        val billed = departure.bill(settled, overdue, scope.now).single()
        stays.close(scope.id, reservationId, scope.now)
        val out = billed.second.checkOut(scope.now)
        bookings.updateRoom(out)
        if (billed.first != billed.second) departure.charge(scope, booking, rows, listOf(out))
        if (late > 0) charges.postRoomLateCheckOut(scope.id, booking.id, row.id, late, LATE_CHECK_OUT, scope.actor)
        if (extras.isNotEmpty()) charges.postRoomExtras(scope.id, booking.id, row.id, extras, scope.actor)
        billing.requireSettled(scope.id, reservationId)
        billing.finish(scope.id, reservationId)
        invoices.queue(scope.id, reservationId, null)
        desk.save(next)
        desk.record(
            scope,
            next,
            BookingHistoryAction.ROOM_CHECKED_OUT,
            mapOf("bookingRoomId" to row.id, "roomId" to row.roomId, "reservationId" to reservationId) +
                (if (early.changed) mapOf("earlyDeparture" to early.detail()) else emptyMap()) +
                (if (late > 0) mapOf("lateSurcharge" to late) else emptyMap()) +
                (if (overdue.isEmpty()) emptyMap() else mapOf("overdueNights" to overdue.values.sumOf { it.nights.size })) +
                (
                    if (extras.isEmpty()) {
                        emptyMap()
                    } else {
                        mapOf("lines" to extras.size, "extrasTotal" to extras.sumOf { it.quantity * it.unitAmount })
                    }
                ),
        )
        flow.roomCheckedOut(scope, booking.id, row, extras, late)
    }

    /** `pendingRooms` tells the desk a LAST_ROOM refusal waits on rooms never checked in (they block that checkout too). */
    private fun refuse(
        booking: Booking,
        reason: String,
        bookingRoomId: String,
        pendingRooms: Int = 0,
    ): Nothing =
        conflict(
            "This room checks out with the booking checkout",
            "BOOKING_INVALID_STATE",
            mapOf("status" to booking.status.name, "reason" to reason, "bookingRoomId" to bookingRoomId) +
                (if (pendingRooms > 0) mapOf("pendingRooms" to pendingRooms) else emptyMap()),
        )

    /** A refusal keeps its code but drops its money param for a caller without `billing.folio.read` (decision I9). */
    private fun unpriced(
        scope: BookingScope,
        failure: BookingFailure,
    ): BookingFailure {
        val money = MONEY_PARAMS[failure.code]
        if (money == null || money !in failure.params || access.seesFolio(scope)) return failure
        return BookingFailure(failure.code, failure.kind, failure.message.orEmpty(), failure.params - money)
    }

    private companion object {
        const val CHECKOUT_STARTED = "CHECKOUT_STARTED"
        const val LAST_ROOM = "LAST_ROOM"
        const val LATE_CHECK_OUT = "Phụ thu trả phòng muộn"

        val MONEY_PARAMS =
            mapOf(
                "BOOKING_CHECKOUT_CASH_PENDING" to "amount",
                "BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED" to "amount",
            )
    }
}
