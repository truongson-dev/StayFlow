package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.UpdateBookingCommand
import com.diid.stayflow.booking.application.port.inbound.PreviewBookingUpdateUseCase
import com.diid.stayflow.booking.application.port.inbound.UpdateBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.application.result.BookingEditPreviewResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.optionalText
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * `PATCH /bookings/{id}` of a HOLD or CONFIRMED booking at [UpdateBookingCommand.version]. Dates, rooms or a present
 * voucher field re-quote the stay, replace the room charges and redeem, swap or release the voucher; `rooms` is the
 * full list (rows left out are cancelled). A CHECKED_IN booking takes the narrower [InHouseBookingEditor].
 */
class UpdateBookingService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val views: BookingViews,
    private val inHouse: InHouseBookingEditor,
    private val preparation: BookingEditPreparation,
) : UpdateBookingUseCase,
    PreviewBookingUpdateUseCase {
    override fun preview(command: UpdateBookingCommand): BookingEditPreviewResult =
        bookingOperation {
            val scope =
                access.require(
                    command.accommodationId,
                    BookingPermission.BOOKING_UPDATE,
                    BookingPermission.FOLIO_READ,
                    write = true,
                )
            work.execute {
                val current = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                current.requireVersion(command.version ?: invalidField("version", "version is required"))
                current.requireStatus(BookingStatus.HOLD, BookingStatus.CONFIRMED)
                val note = if (command.note == null) current.note else optionalText(command.note.value, "note", Booking.NOTE_MAX)
                current.revise(
                    command.checkIn ?: current.checkInAt,
                    command.checkOut ?: current.checkOutAt,
                    current.source,
                    note,
                    current.voucherCode,
                    scope.now,
                )
                preparation.contacts(scope, current, command, validateOnly = true)
                preparation.preview(scope, current, preparation.prepare(scope, current, command))
            }
        }

    override fun execute(command: UpdateBookingCommand): BookingDetailResult =
        bookingOperation {
            val version = command.version ?: invalidField("version", "version is required")
            val source = command.source?.let { BookingSource.parse(it, "source") }
            val note = command.note?.let { optionalText(it.value, "note", Booking.NOTE_MAX) }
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
            val scope = access.require(command.accommodationId, BookingPermission.BOOKING_UPDATE, write = true)
            work.execute {
                val current = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                current.requireVersion(version)
                if (current.status == BookingStatus.CHECKED_IN) {
                    if (command.bookerGuestId != null || command.booker != null || command.bookingForOther != null ||
                        command.stayingGuestId != null || command.stayingGuest != null
                    ) {
                        invalidField("booker", "Booking contacts cannot change after check-in")
                    }
                    val voucherSent = command.voucherCode != null
                    val voucherCode =
                        command.voucherCode
                            ?.value
                            ?.trim()
                            ?.takeIf { it.isNotEmpty() }
                    val edit = InHouseEdit(command.checkIn, command.checkOut, source, note, voucherSent, voucherCode, requests)
                    inHouse.edit(scope, current, edit, if (command.note == null) current.note else note)
                    return@execute
                }
                current.requireStatus(BookingStatus.HOLD, BookingStatus.CONFIRMED)
                preparation.contacts(scope, current, command, validateOnly = true)
                val plan = preparation.prepare(scope, current, command)
                val confirmedPreview =
                    command.confirmationToken?.let { token ->
                        access.require(command.accommodationId, BookingPermission.FOLIO_READ)
                        val projected = preparation.preview(scope, current, plan)
                        if (token != projected.confirmationToken) {
                            conflict("Booking price or payments changed; review the updated amounts", "BOOKING_PRICE_CHANGED")
                        }
                        projected
                    }
                val contacts = preparation.contacts(scope, current, command, validateOnly = false)
                val interval = plan.interval
                val moved = interval.from != current.checkInAt || interval.to != current.checkOutAt
                val noteValue = if (command.note == null) current.note else note
                if (!moved && requests == null && command.voucherCode == null) {
                    val next =
                        contacts.revise(
                            current.checkInAt,
                            current.checkOutAt,
                            source ?: current.source,
                            noteValue,
                            current.voucherCode,
                            scope.now,
                        )
                    desk.save(next)
                    desk.record(scope, next, BookingHistoryAction.UPDATED, changes(current, next))
                    return@execute
                }
                val pending = plan.pending
                val planned = plan.planned
                val dropped = plan.dropped
                val quote = requireNotNull(plan.quote)
                val next = contacts.revise(interval.from, interval.to, source ?: current.source, noteValue, quote.voucherCode, scope.now)
                desk.save(next)
                val saved =
                    planned.zip(quote.rooms).map { (plan, priced) ->
                        val ratePlan = RatePlan.parse(priced.ratePlan, "ratePlan")
                        val row = plan.existing
                        if (row == null) {
                            desk
                                .newRows(
                                    next,
                                    listOf(plan),
                                    quote.copy(rooms = listOf(priced)),
                                    scope.now,
                                ).single()
                                .also(bookings::insertRoom)
                        } else {
                            row
                                .revised(
                                    plan.roomType.id,
                                    plan.room?.roomId,
                                    ratePlan,
                                    priced.baseAmount,
                                    priced.roomTotal,
                                    priced.dates,
                                    scope.now,
                                ).also(bookings::updateRoom)
                        }
                    }
                dropped.forEach { bookings.updateRoom(it.cancelled(scope.now)) }
                desk.charge(scope, next, saved, quote.subtotal, plan.givenUp)
                val fees = desk.chargeRoomFees(scope, current, dropped, quote.subtotal, BookingDesk.CANCELLATION_FEE)
                confirmedPreview?.let { preparation.requirePosted(scope, current.id, it) }
                val detail =
                    changes(current, next) +
                        mapOf(
                            "rooms" to saved.map { it.historyDetail() },
                            "removedRooms" to dropped.map { it.id },
                            "removedRoomFees" to fees,
                        )
                desk.record(scope, next, BookingHistoryAction.UPDATED, detail)
                assignments(pending, saved).forEach { desk.record(scope, next, BookingHistoryAction.ROOM_ASSIGNED, it) }
            }
            views.detail(scope, command.bookingId)
        }

    /** Before/after of the changed business columns; the note's text is never recorded, only that it changed. */
    private fun changes(
        before: Booking,
        after: Booking,
    ): Map<String, Any?> {
        val old = before.snapshot()
        val new = after.snapshot()
        val changed = new.keys.filter { old[it] != new[it] }.associateWith { mapOf("from" to old[it], "to" to new[it]) }
        return mapOf(
            "changes" to changed,
            "noteChanged" to (before.note != after.note),
            "version" to after.version,
            "bookerChanged" to (before.bookerGuestId != after.bookerGuestId),
            "stayingGuestChanged" to (before.stayingGuestId != after.stayingGuestId || before.bookingForOther != after.bookingForOther),
        )
    }

    /** Rows that received a room they did not have: new rows with a room and moved rows. */
    private fun assignments(
        before: Map<String, BookingRoom>,
        after: List<BookingRoom>,
    ): List<Map<String, Any?>> =
        after.mapNotNull { row ->
            val previous = before[row.id]?.roomId
            if (row.roomId == null || row.roomId == previous) return@mapNotNull null
            mapOf("bookingRoomId" to row.id, "roomId" to row.roomId, "previousRoomId" to previous)
        }
}
