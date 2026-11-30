package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.UpdateBookingCommand
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.RoomCharge
import com.diid.stayflow.booking.application.port.outbound.StayQuote
import com.diid.stayflow.booking.application.result.BookingEditPreviewResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.CapacityRule
import java.security.MessageDigest

/** A shared read-only plan; save revalidates the exact same availability and pricing rules under locks. */
class BookingEditPreparation(
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val checker: RoomAvailabilityChecker,
    private val guests: BookingStayGuests,
    private val folios: BookingFolios,
) {
    fun contacts(
        scope: BookingScope,
        current: Booking,
        command: UpdateBookingCommand,
        validateOnly: Boolean,
    ): Booking {
        val bookerChanged = command.bookerGuestId != null || command.booker != null
        val intendedChanged = command.stayingGuestId != null || command.stayingGuest != null
        val source = command.source?.let { BookingSource.parse(it, "source") } ?: current.source
        val booker =
            if (bookerChanged) {
                desk.booker(
                    scope,
                    command.bookerGuestId,
                    command.booker,
                    source,
                    validateOnly = validateOnly,
                )
            } else {
                current.bookerGuestId
            }
        val other = command.bookingForOther ?: current.bookingForOther
        if (!other && intendedChanged) invalidField("stayingGuest", "Send an intended guest only when booking for another person")
        val intended =
            when {
                other && intendedChanged -> {
                    desk.booker(
                        scope,
                        command.stayingGuestId,
                        command.stayingGuest,
                        source,
                        field = "stayingGuest",
                        validateOnly = validateOnly,
                    )
                }

                other -> {
                    current.stayingGuestId ?: invalidField("stayingGuest", "An intended guest is required")
                }

                command.bookingForOther != null || bookerChanged -> {
                    booker
                }

                else -> {
                    current.stayingGuestId
                }
            }
        return current.copy(bookerGuestId = booker, bookingForOther = other, stayingGuestId = intended)
    }

    fun prepare(
        scope: BookingScope,
        current: Booking,
        command: UpdateBookingCommand,
    ): BookingEditPlan {
        val interval = stayInterval(command.checkIn ?: current.checkInAt, command.checkOut ?: current.checkOutAt)
        val moved = interval.from != current.checkInAt || interval.to != current.checkOutAt
        if (!moved && command.rooms == null && command.voucherCode == null) {
            return BookingEditPlan(interval, emptyMap(), emptyList(), emptyList(), null)
        }
        val voucher =
            if (command.voucherCode ==
                null
            ) {
                current.voucherCode
            } else {
                command.voucherCode.value
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
            }
        val pending = bookings.rooms(scope.id, listOf(current.id)).filter { it.status == BookingRoomStatus.PENDING }.associateBy { it.id }
        val requests =
            command.rooms?.mapIndexed { index, room ->
                RoomRequest(
                    "rooms[$index]",
                    room.bookingRoomId?.trim()?.takeIf { it.isNotEmpty() },
                    room.roomTypeId,
                    room.roomId,
                    room.ratePlan,
                )
            }
        val planned =
            desk.plan(
                scope,
                requests ?: pending.values.map { RoomRequest("rooms", it.id, it.roomTypeId, it.roomId, null) },
                pending,
            )
        val kept = planned.mapNotNull { it.existing?.id }.toSet()
        val dropped = pending.values.filter { it.id !in kept }
        val occupants = guests.occupants(scope.id, current.id).groupBy { it.bookingRoomId }
        if (dropped.any { occupants.containsKey(it.id) }) invalidField("rooms", "A booking room with occupants cannot be removed")
        planned.forEach { plan ->
            plan.existing?.let { row ->
                occupants[row.id]?.let { CapacityRule.require(plan.roomType, it.map { person -> person.ageGroup }, row.id) }
            }
        }
        val assigned = planned.mapNotNull { it.room }
        checker.lock(scope.id, assigned.map { it.roomId }, planned.map { it.roomType.id })
        checker.requireAvailable(scope, interval, assigned, excludeBookingId = current.id)
        checker.requireTypeCapacity(scope, interval, planned.demand(), excludeBookingId = current.id)
        val reprice = moved || requests != null || command.voucherCode != null
        // A voucher applied now never saw the rooms that leave.
        val givenUp = if (voucher.equals(current.voucherCode, ignoreCase = true)) dropped.sumOf { it.roomTotal } else 0L
        val quote = if (reprice) desk.quote(scope, interval, planned, voucher, current.id, givenUp) else null
        if (quote != null) desk.requireNightlyDeparture(scope, interval, planned, quote, moved)
        return BookingEditPlan(interval, pending, planned, dropped, quote, givenUp)
    }

    fun requirePosted(
        scope: BookingScope,
        bookingId: String,
        preview: BookingEditPreviewResult,
    ) {
        val actual = folios.current(scope.id, bookingId)
        if (actual.total != preview.proposedTotal || actual.vat != preview.vat || actual.paid != preview.paid) {
            conflict("Booking price or payments changed; review the updated amounts", "BOOKING_PRICE_CHANGED")
        }
    }

    fun preview(
        scope: BookingScope,
        current: Booking,
        plan: BookingEditPlan,
    ): BookingEditPreviewResult {
        val before = folios.current(scope.id, current.id, lock = true)
        val quote = plan.quote
        val fees = desk.roomFees(scope, current, plan.dropped, quote?.subtotal ?: 0)
        val proposed =
            if (quote == null) {
                before
            } else {
                folios.previewRoomCharges(
                    scope.id,
                    current.id,
                    plan.planned.zip(quote.rooms).mapIndexed { index, (room, price) ->
                        RoomCharge(room.existing?.id ?: "preview-$index", room.roomType.name, price.roomTotal)
                    },
                    quote.discount,
                    fees.map { RoomCharge(it.key, BookingDesk.CANCELLATION_FEE, it.value) },
                )
            }
        val fingerprint =
            listOf(
                scope.id,
                current.id,
                current.version,
                before.total,
                before.paid,
                proposed.total,
                proposed.paid,
                proposed.vat,
                quote,
                plan.planned.map { listOf(it.existing?.id, it.roomType.id, it.room?.roomId) },
                fees,
            ).joinToString("|")
        val token =
            MessageDigest
                .getInstance(
                    "SHA-256",
                ).digest(fingerprint.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
        return BookingEditPreviewResult(current.version, before.total, proposed.total, proposed.paid, proposed.balance, proposed.vat, token)
    }
}

/** [givenUp] is the room price of [dropped] the booking's voucher counted, which takes its share of the discount along. */
data class BookingEditPlan(
    val interval: StayInterval,
    val pending: Map<String, BookingRoom>,
    val planned: List<PlannedRoom>,
    val dropped: List<BookingRoom>,
    val quote: StayQuote?,
    val givenUp: Long = 0,
)
