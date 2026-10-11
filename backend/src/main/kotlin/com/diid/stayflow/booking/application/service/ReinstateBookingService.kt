package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ReinstateBookingCommand
import com.diid.stayflow.booking.application.port.inbound.ReinstateBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.forbidden
import com.diid.stayflow.booking.domain.exception.invalid
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * B36 reinstate of a NO_SHOW booking (`booking.booking.update`), modelled on OPERA Cloud "Reinstating No Show
 * Reservations":
 *
 * ```text
 * NO_SHOW, same business date as the no-show, departure ahead ─► arrival = now, departure kept
 *   ─► its no-show rooms still free for now → departure (assigned rooms, then room-type capacity), else
 *       BOOKING_ROOM_NOT_AVAILABLE and nothing changes
 *   ─► folio: no-show fee (and waivers since) removed, reopened, the unpaid closure debt back on it
 *   ─► rows PENDING, re-priced, voucher redeemed again
 *   ─► CONFIRMED, history REINSTATED
 * ```
 *
 * The money the no-show kept goes back to being paid on the stay, which is a change to the folio, so when any was kept
 * this also needs `billing.folio.adjust` (`BOOKING_FORBIDDEN`). The debt's return is the reinstate's own step and needs
 * nothing more.
 */
class ReinstateBookingService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val policies: BookingPolicies,
    private val folios: BookingFolios,
    private val views: BookingViews,
) : ReinstateBookingUseCase {
    override fun execute(command: ReinstateBookingCommand): BookingDetailResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.BOOKING_UPDATE, write = true)
            work.execute {
                val current = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                val noShowAt = current.noShowAt
                val next = current.reinstate(scope.now, scope.accommodation, policies.hold(scope.id))
                val allRows = bookings.rooms(scope.id, listOf(current.id))
                val rows = allRows.filter { it.status == BookingRoomStatus.NO_SHOW }
                if (rows.isEmpty()) invalid("The booking has no room to reinstate")
                // The no-show released the voucher; a room cancelled before it stays gone with its share.
                val givenUp = allRows.filter { it.status == BookingRoomStatus.CANCELLED }.sumOf { it.roomTotal }
                val interval = StayInterval(next.checkInAt, next.checkOutAt)
                val types = catalog.roomTypes(scope.id).associateBy { it.id }
                val assigned = rows.mapNotNull { it.roomId }.toSet()
                val rooms = if (assigned.isEmpty()) emptyMap() else catalog.rooms(scope.id, assigned).associateBy { it.roomId }
                val planned =
                    rows.map { row ->
                        val type = types[row.roomTypeId]?.takeIf { it.isActive } ?: invalid("The room type is no longer sold")
                        PlannedRoom(null, type, row.roomId?.let { rooms[it] ?: invalid("The room no longer exists") }, row.ratePlan)
                    }
                checker.lock(scope.id, assigned, planned.map { it.roomType.id })
                checker.requireAvailable(scope, interval, planned.mapNotNull { it.room }, excludeBookingId = current.id)
                checker.requireTypeCapacity(scope, interval, planned.demand(), excludeBookingId = current.id)
                val quote = desk.quote(scope, interval, planned, next.voucherCode, current.id, givenUp)
                val fee = folios.reinstate(scope.id, current.id, rows.map { it.id }.toSet(), requireNotNull(noShowAt), scope.author())
                if (fee > 0 && !access.allows(scope, BookingPermission.FOLIO_ADJUST)) {
                    forbidden("Giving back the money a no-show kept needs billing.folio.adjust")
                }
                desk.save(next)
                val reinstated =
                    rows.zip(quote.rooms).map { (row, priced) ->
                        row
                            .reinstated(
                                RatePlan.parse(priced.ratePlan, "ratePlan"),
                                priced.baseAmount,
                                priced.roomTotal,
                                priced.dates,
                                scope.now,
                            ).also(bookings::updateRoom)
                    }
                desk.charge(scope, next, reinstated, quote.subtotal, givenUp)
                desk.record(
                    scope,
                    next,
                    BookingHistoryAction.REINSTATED,
                    mapOf(
                        "from" to current.status.name,
                        "to" to next.status.name,
                        "checkIn" to next.checkInAt.toString(),
                        "reversedFee" to fee,
                        "rooms" to reinstated.map { it.historyDetail() },
                    ),
                )
            }
            views.detail(scope, command.bookingId)
        }
}
