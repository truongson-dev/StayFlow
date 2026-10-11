package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ReinstateBookingRoomCommand
import com.diid.stayflow.booking.application.port.inbound.ReinstateBookingRoomUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden
import com.diid.stayflow.booking.domain.exception.invalid
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * B79 reinstate of one NO_SHOW room of a CHECKED_IN booking (`booking.booking.update`), modelled on OPERA Cloud
 * "Reinstating No Show Reservations" applied to a single room of a group:
 *
 * ```text
 * booking CHECKED_IN, no checkout workflow, row NO_SHOW posted this business date, departure ahead
 *   ─► its room (else room-type capacity) still free from now to the departure, else BOOKING_ROOM_NOT_AVAILABLE
 *   ─► folio: that room's no-show fee off (waivers trimmed to the fees left) ─► row PENDING, expected from now,
 *       re-priced from now to the departure like a reinstated booking ─► room charges and voucher re-applied
 *   ─► history REINSTATED with the bookingRoomId
 * ```
 *
 * The money the room kept goes back to being paid on the stay, so when any was kept this also needs
 * `billing.folio.adjust`. The booking row lock serializes concurrent calls; a repeat on a room already reinstated answers the booking unchanged.
 */
class ReinstateBookingRoomService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val policies: BookingPolicies,
    private val folios: BookingFolios,
    private val views: BookingViews,
) : ReinstateBookingRoomUseCase {
    override fun execute(command: ReinstateBookingRoomCommand): BookingDetailResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.BOOKING_UPDATE, write = true)
            work.execute {
                val current = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                val rows = bookings.rooms(scope.id, listOf(current.id))
                val row = rows.firstOrNull { it.id == command.bookingRoomId } ?: missing("Booking room not found")
                if (row.status == BookingRoomStatus.PENDING && row.reinstatedAt != null) return@execute
                val next = current.reinstateRoom(row, scope.now, scope.accommodation, policies.hold(scope.id))
                if (bookings.findCheckout(scope.id, current.id) != null) {
                    conflict(
                        "The checkout has started; the room can no longer be reinstated",
                        "BOOKING_INVALID_STATE",
                        mapOf("status" to current.status.name, "reason" to CHECKOUT_STARTED, "bookingRoomId" to row.id),
                    )
                }
                val type =
                    catalog.roomTypes(scope.id).firstOrNull { it.id == row.roomTypeId && it.isActive }
                        ?: invalid("The room type is no longer sold")
                val room =
                    row.roomId?.let { id ->
                        catalog.rooms(scope.id, setOf(id)).singleOrNull() ?: invalid("The room no longer exists")
                    }
                if (room != null && rows.any { it.id != row.id && it.status.live && it.roomId == room.roomId }) {
                    conflict(
                        "Another room of this booking holds the room",
                        "BOOKING_ROOM_NOT_AVAILABLE",
                        mapOf("roomId" to room.roomId, "reasons" to "BOOKED"),
                    )
                }
                checker.lock(scope.id, listOfNotNull(room?.roomId), listOf(type.id))
                val ahead = StayInterval(scope.now, current.checkOutAt)
                checker.requireAvailable(scope, ahead, listOfNotNull(room), excludeBookingId = current.id)
                val sameType = rows.count { it.id != row.id && it.status.live && it.roomTypeId == type.id }
                checker.requireTypeCapacity(scope, ahead, mapOf(type.id to sameType + 1), excludeBookingId = current.id)
                val priced = desk.quote(scope, ahead, listOf(PlannedRoom(null, type, room, row.ratePlan)), null, current.id).rooms.single()
                val fee = folios.reinstateRoom(scope.id, current.id, row.id, requireNotNull(row.noShowAt), scope.author())
                if (fee > 0 && !access.allows(scope, BookingPermission.FOLIO_ADJUST)) {
                    forbidden("Giving back the money a no-show kept needs billing.folio.adjust")
                }
                desk.save(next)
                val reinstated =
                    row
                        .reinstated(
                            RatePlan.parse(priced.ratePlan, "ratePlan"),
                            priced.baseAmount,
                            priced.roomTotal,
                            priced.dates,
                            scope.now,
                            inHouse = true,
                        ).also(bookings::updateRoom)
                val charged = rows.map { if (it.id == row.id) reinstated else it }.filter { it.status.charged }
                desk.charge(scope, next, charged, charged.sumOf { it.roomTotal }, Math.negateExact(row.roomTotal))
                desk.record(
                    scope,
                    next,
                    BookingHistoryAction.REINSTATED,
                    mapOf(
                        "bookingRoomId" to row.id,
                        "from" to row.status.name,
                        "to" to reinstated.status.name,
                        "reversedFee" to fee,
                        "rooms" to listOf(reinstated.historyDetail()),
                    ),
                )
            }
            views.detail(scope, command.bookingId)
        }

    private companion object {
        const val CHECKOUT_STARTED = "CHECKOUT_STARTED"
    }
}
