package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.MoveRoomCommand
import com.diid.stayflow.booking.application.port.inbound.MoveRoomUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.requiredText
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.CapacityRule

/**
 * B39 in-house room move, after OPERA's Room Move: the guest changes room, folio and occupants stay with the stay.
 *
 * ```text
 * booking CHECKED_IN, not overdue, no checkout workflow, row IN_HOUSE ─► reason ─► lock both rooms (+ new type)
 *   ─► new room free from now to check-out and READY (clean, vacant) ─► another type: still a room of it left
 *   ─► rate kept, or rerate: the dates before today keep their price, the rest is quoted at the new type
 *   ─► reservation moves: old room DIRTY + one cleaning task, new room OCCUPIED, same guest QR
 *   ─► row on the new room (and type) ─► re-rated: folio room charges replaced ─► history room_moved
 * ```
 *
 * A re-rate also needs `booking.booking.update`: it changes the booking's price. An hourly stay, or one priced before
 * the per-date breakdown, keeps its price.
 */
class MoveRoomService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val departure: StayDeparture,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val stays: BookingStays,
    private val guests: BookingStayGuests,
    private val views: BookingViews,
) : MoveRoomUseCase {
    override fun execute(command: MoveRoomCommand): BookingDetailResult =
        bookingOperation {
            val reason = requiredText(command.reason, "reason", Booking.NOTE_MAX)
            val roomId = command.roomId?.trim()?.takeIf { it.isNotEmpty() } ?: invalidField("roomId", "roomId is required")
            val rerate = command.rerate == true
            val permissions =
                if (rerate) {
                    arrayOf(BookingPermission.STAY_CHECK_IN, BookingPermission.BOOKING_UPDATE)
                } else {
                    arrayOf(BookingPermission.STAY_CHECK_IN)
                }
            val scope = access.require(command.accommodationId, *permissions, write = true)
            work.execute {
                val booking = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                val next = booking.moveRoom(scope.now)
                if (bookings.findCheckout(scope.id, booking.id) != null) {
                    conflict(
                        "The checkout has started; the room checks out instead",
                        "BOOKING_INVALID_STATE",
                        mapOf("status" to booking.status.name, "reason" to CHECKOUT_STARTED, "bookingRoomId" to command.bookingRoomId),
                    )
                }
                val rows = bookings.rooms(scope.id, listOf(booking.id))
                val row = rows.firstOrNull { it.id == command.bookingRoomId } ?: missing("Booking room not found")
                row.requireInHouse()
                val fromRoomId = requireNotNull(row.roomId) { "An in-house row has a room" }
                if (roomId == fromRoomId) invalidField("roomId", "The guest is already in this room")
                val target = catalog.rooms(scope.id, setOf(roomId)).singleOrNull() ?: invalidField("roomId", "Room not found")
                if (rows.any { it.id != row.id && it.status.live && it.roomId == roomId }) {
                    invalidField("roomId", "Another room of this booking holds the room")
                }
                val typeChanged = target.roomTypeId != row.roomTypeId
                if (rerate && !typeChanged) invalidField("rerate", "The room type is unchanged; the rate is kept")
                if (rerate && (row.ratePlan == RatePlan.HOUR || row.pricedDates.isEmpty())) {
                    invalidField("rerate", "An hourly stay, or one without a price per date, keeps its price")
                }
                checker.lock(scope.id, listOf(fromRoomId, roomId), if (typeChanged) listOf(target.roomTypeId) else emptyList())
                val targetType =
                    catalog.roomTypes(scope.id).firstOrNull { it.id == target.roomTypeId && it.isActive }
                        ?: invalidField("roomId", "Room type not found")
                val occupants = guests.occupants(scope.id, booking.id).filter { it.bookingRoomId == row.id }
                CapacityRule.require(targetType, occupants.map { it.ageGroup }, row.id)
                val ahead = StayInterval(scope.now, booking.checkOutAt)
                checker.requireAvailable(scope, ahead, listOf(target), excludeBookingId = booking.id, requireReady = true)
                if (typeChanged) {
                    val sameType = rows.count { it.id != row.id && it.status.live && it.roomTypeId == target.roomTypeId }
                    checker.requireTypeCapacity(scope, ahead, mapOf(target.roomTypeId to sameType + 1), excludeBookingId = booking.id)
                }
                val today = scope.accommodation.today(scope.now)
                val moved = if (rerate) rerated(scope, booking, row, target) else row.moved(target.roomTypeId, roomId, today, scope.now)
                stays.move(scope.id, requireNotNull(row.reservationId) { "An in-house row has a reservation" }, roomId)
                bookings.updateRoom(moved)
                if (rerate) departure.charge(scope, next, rows, listOf(moved))
                desk.save(next)
                desk.record(
                    scope,
                    next,
                    BookingHistoryAction.ROOM_MOVED,
                    mapOf(
                        "bookingRoomId" to row.id,
                        "reservationId" to row.reservationId,
                        "fromRoomId" to fromRoomId,
                        "toRoomId" to roomId,
                        "fromRoomTypeId" to row.roomTypeId,
                        "toRoomTypeId" to target.roomTypeId,
                        "reason" to reason,
                        "rerated" to rerate,
                        "roomTotal" to mapOf("from" to row.roomTotal, "to" to moved.roomTotal),
                    ),
                )
            }
            views.detail(scope, command.bookingId)
        }

    /**
     * The dates before today keep their price (the nights slept in the old room); the stay from today on is quoted at
     * the new room type, the whole stay when nothing was slept yet.
     */
    private fun rerated(
        scope: BookingScope,
        booking: Booking,
        row: BookingRoom,
        target: BookableRoom,
    ): BookingRoom {
        val today = scope.accommodation.today(scope.now)
        val (keptBase, kept) = row.pricedBefore(today)
        if (kept.size == row.pricedDates.size) return row.moved(target.roomTypeId, target.roomId, today, scope.now)
        val type =
            catalog.roomTypes(scope.id).firstOrNull { it.id == target.roomTypeId && it.isActive }
                ?: invalidField("roomId", "Room type not found")
        // A reinstated group room starts later than its booking; never sell its no-show nights again.
        val pricedUntil = if (kept.isEmpty()) null else scope.accommodation.startOf(today)
        val priced =
            desk
                .quote(
                    scope,
                    StayInterval(row.reinstatedAt ?: booking.checkInAt, booking.checkOutAt),
                    listOf(PlannedRoom(row, type, target, row.ratePlan, pricedUntil)),
                    null,
                    booking.id,
                ).rooms
                .single()
        // An OVERNIGHT quote re-adds every date after its first night; a date kept at the old price is never priced twice.
        val keptDates = kept.map { it.date }.toSet()
        val added = priced.dates.filter { it.date !in keptDates }
        val (addedBase, addedTotal) =
            if (added.size == priced.dates.size) {
                priced.baseAmount to priced.roomTotal
            } else {
                Math.multiplyExact(priced.baseAmount, added.size.toLong()) / maxOf(1, priced.dates.size) to added.sumOf { it.amount }
            }
        return row.movedRerated(
            target.roomTypeId,
            target.roomId,
            Math.addExact(keptBase, addedBase),
            Math.addExact(kept.sumOf { it.amount }, addedTotal),
            kept + added,
            today,
            scope.now,
        )
    }

    private companion object {
        const val CHECKOUT_STARTED = "CHECKOUT_STARTED"
    }
}
