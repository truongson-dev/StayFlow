package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ExtendReservationCommand
import com.diid.stayflow.booking.application.command.MoveReservationCommand
import com.diid.stayflow.booking.application.port.inbound.ExtendReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.QuoteRoomRequest
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.domain.exception.BookingInvalidInputReason
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.StayPrice
import com.diid.stayflow.booking.domain.model.requiredText
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.diid.stayflow.booking.domain.service.CapacityRule
import java.time.temporal.ChronoUnit

/** Actual stay dates and occupancy change together with its original financial account. */
class ManageReservationService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val desk: ManagedReservationDesk,
    private val stays: ReservationStays,
    private val reservations: ManagedReservationRepository,
    private val intents: ReservationCheckoutIntents,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val pricing: BookingPricing,
    private val people: ReservationOccupants,
    private val views: ManagedReservationViews,
) : ExtendReservationUseCase,
    MoveReservationUseCase {
    override fun execute(command: ExtendReservationCommand) =
        extend(command.copy(checkOut = command.checkOut.truncatedTo(ChronoUnit.SECONDS)))

    private fun extend(command: ExtendReservationCommand) =
        bookingOperation {
            val scope = access.require(command.accommodationId, "reservation.reservation.update", write = true)
            work.execute {
                val (row, stay) = desk.locked(scope, command.reservationId)
                row.requireInHouse()
                requireNoCheckout(scope, row)
                if (command.checkOut == stay.expiresAt) return@execute views.detail(scope, row.id)
                stayInterval(row.checkedInAt, command.checkOut)
                if (!command.checkOut.isAfter(stay.expiresAt)) {
                    invalidField(
                        "checkOut",
                        "Extend to a later future date; early departure uses checkout",
                        BookingInvalidInputReason.IN_HOUSE_STAY_CAN_ONLY_EXTEND,
                    )
                }
                if (!command.checkOut.isAfter(scope.now)) {
                    invalidField(
                        "checkOut",
                        "Extend to a later future date; early departure uses checkout",
                        BookingInvalidInputReason.CHECK_OUT_MUST_BE_IN_FUTURE,
                    )
                }
                val ahead = StayInterval(minOf(scope.now, stay.expiresAt), command.checkOut)
                val room = catalog.rooms(scope.id, setOf(row.roomId)).singleOrNull() ?: missing("Room not found")
                checker.requireAvailable(scope, ahead, listOf(room), excludeReservationIds = setOf(row.id))
                checker.requireTypeCapacity(scope, ahead, mapOf(row.roomTypeId to 1), excludeReservationId = row.id)
                // A trimmed nightly quote may end before its access window. Hourly prices already cover every
                // accepted hour; a midnight before an after-midnight admission is never a valid pricing anchor.
                val pricedUntil =
                    if (row.ratePlan == RatePlan.HOUR) {
                        stay.expiresAt
                    } else {
                        row.pricedDates
                            .lastOrNull()
                            ?.date
                            ?.plusDays(1)
                            ?.let(scope.accommodation::startOf)
                            ?.takeIf { it.isAfter(row.checkedInAt) && it.isBefore(stay.expiresAt) }
                            ?: stay.expiresAt
                    }
                val quote =
                    pricing
                        .quote(
                            scope.id,
                            row.checkedInAt,
                            command.checkOut,
                            listOf(QuoteRoomRequest(row.roomTypeId, row.ratePlan.name, pricedUntil)),
                            null,
                            row.bookingId,
                        ).rooms
                        .single()
                val changed =
                    row
                        .priced(row.price.extended(quote.baseAmount, quote.roomTotal, quote.dates), scope.now)
                        .copy(expiresAt = command.checkOut)
                stays.extendBookingStay(scope.id, row.id, command.checkOut, scope.now)
                desk.price(scope, changed, "Tiền phòng")
                desk.record(
                    scope,
                    changed,
                    "stay.extended",
                    mapOf("from" to stay.expiresAt.toString(), "to" to command.checkOut.toString()),
                )
                views.detail(scope, row.id)
            }
        }

    override fun execute(command: MoveReservationCommand) =
        bookingOperation {
            val reason = requiredText(command.reason, "reason", Booking.NOTE_MAX)
            val scope =
                access.require(
                    command.accommodationId,
                    BookingPermission.STAY_CHECK_IN,
                    "reservation.reservation.update",
                    write = true,
                )
            work.execute {
                val target = catalog.rooms(scope.id, setOf(command.roomId)).singleOrNull() ?: invalidField("roomId", "Room not found")
                val (row, stay) = desk.locked(scope, command.reservationId, target.roomId, target.roomTypeId)
                row.requireInHouse()
                requireNoCheckout(scope, row)
                if (row.roomId == target.roomId) return@execute views.detail(scope, row.id)
                if (!stay.expiresAt.isAfter(scope.now)) {
                    conflict("Extend the overdue stay before moving rooms", "BOOKING_EXTENSION_REQUIRED")
                }
                val type =
                    catalog.roomTypes(scope.id).singleOrNull { it.id == target.roomTypeId && it.isActive }
                        ?: invalidField("roomId", "Room type not found")
                CapacityRule.require(type, people.read(scope.id, setOf(row.id), false).map { it.ageGroup }, row.id)
                val ahead = StayInterval(scope.now, stay.expiresAt)
                checker.requireAvailable(scope, ahead, listOf(target), excludeReservationIds = setOf(row.id), requireReady = true)
                checker.requireTypeCapacity(scope, ahead, mapOf(type.id to 1), excludeReservationId = row.id)
                val today = scope.accommodation.today(scope.now)
                val hosted = row.price.hosted(today, row.roomId, row.roomTypeId).dates
                var price = row.price.copy(dates = hosted)
                if (command.rerate) {
                    if (row.roomTypeId == type.id) invalidField("rerate", "Room type is unchanged")
                    if (row.ratePlan == RatePlan.HOUR || hosted.isEmpty()) invalidField("rerate", "This stay keeps its accepted price")
                    val kept = hosted.filter { it.date.isBefore(today) }
                    // An overnight guest admitted after midnight has already bought the preceding night's price.
                    // Once all sold nights were consumed, moving rooms must not try to quote before that admission.
                    if (kept.size < hosted.size) {
                        val quote =
                            pricing
                                .quote(
                                    scope.id,
                                    row.checkedInAt,
                                    stay.expiresAt,
                                    listOf(
                                        QuoteRoomRequest(
                                            type.id,
                                            row.ratePlan.name,
                                            scope.accommodation.startOf(today).takeIf { kept.isNotEmpty() },
                                        ),
                                    ),
                                    null,
                                    row.bookingId,
                                ).rooms
                                .single()
                        val added = quote.dates.filter { night -> kept.none { it.date == night.date } }
                        val keptBase = proportion(row.baseAmount, kept.size, hosted.size)
                        val addedBase = proportion(quote.baseAmount, added.size, quote.dates.size)
                        price =
                            StayPrice(
                                row.ratePlan,
                                Math.addExact(keptBase, addedBase),
                                (kept + added).fold(0L) { sum, date -> Math.addExact(sum, date.amount) },
                                kept + added,
                            )
                    }
                }
                stays.moveBookingStay(scope.id, row.id, target.roomId, scope.now)
                val changed = row.priced(price, scope.now).copy(roomId = target.roomId, roomTypeId = target.roomTypeId)
                if (command.rerate) desk.price(scope, changed, "Tiền phòng") else reservations.update(changed)
                desk.record(
                    scope,
                    changed,
                    "stay.room_moved",
                    mapOf(
                        "fromRoomId" to row.roomId,
                        "toRoomId" to target.roomId,
                        "reason" to reason,
                        "rerated" to command.rerate,
                    ),
                )
                views.detail(scope, row.id)
            }
        }

    private fun requireNoCheckout(
        scope: BookingScope,
        row: ManagedReservation,
    ) {
        if (intents.find(scope.id, row.id)?.active == true) {
            conflict("Cancel the active checkout before editing the stay", "RESERVATION_CHECKOUT_STARTED")
        }
    }

    private fun proportion(
        amount: Long,
        part: Int,
        whole: Int,
    ): Long =
        if (whole == 0) {
            0
        } else {
            amount
                .toBigInteger()
                .multiply(part.toBigInteger())
                .divide(whole.toBigInteger())
                .longValueExact()
        }
}
