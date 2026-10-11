package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.diid.stayflow.booking.application.command.CheckInRoomCommand
import com.diid.stayflow.booking.application.command.ReceiveWalkInCommand
import com.diid.stayflow.booking.application.port.inbound.CheckInRoomsUseCase
import com.diid.stayflow.booking.application.port.inbound.CreateWalkInBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadEarlyCheckInUseCase
import com.diid.stayflow.booking.application.port.inbound.ReceiveWalkInUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.BookingRoomQuery
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.optionalText
import com.diid.stayflow.booking.domain.service.EarlySurchargeRule

/**
 * All rooms and occupants commit together. A taken room/person rolls back the booking and its financial effects.
 * Every room pays its own early check-in surcharge (B78), so before any room checks in the clerk confirms their sum
 * once: `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED` carries the total, which [ReceiveWalkInCommand.applyEarlySurcharge]
 * then applies to or waives for every room.
 */
class ReceiveWalkInService(
    private val work: BookingUnitOfWork,
    private val create: CreateWalkInBookingUseCase,
    private val checkIn: CheckInRoomsUseCase,
    private val early: ReadEarlyCheckInUseCase,
) : ReceiveWalkInUseCase {
    override fun execute(command: ReceiveWalkInCommand): BookingDetailResult =
        bookingOperation {
            val allocations = command.allocations?.takeIf { it.isNotEmpty() } ?: invalidField("rooms", "Assign guests to at least one room")
            val code = command.groupCode?.trim()?.takeIf { it.isNotEmpty() } ?: invalidField("checkinGroupCode", "Group code is required")
            val ids =
                allocations.flatMap { allocation ->
                    if (allocation.roomId.isNullOrBlank()) invalidField("rooms", "Room is required")
                    val people = allocation.identityIds?.takeIf { it.isNotEmpty() } ?: invalidField("rooms", "Every room must have guests")
                    if (people.any { it.isNullOrBlank() }) invalidField("people", "Identity is required")
                    people
                }
            if (ids.distinct().size != ids.size) invalidField("people", "A guest can occupy only one room")
            val processCaseId = optionalText(command.processCaseId, "processCaseId", MAX_PROCESS_CASE_ID)
            val bookerIdentityId = command.bookerIdentityId?.trim()?.takeIf { it.isNotEmpty() }
            if (bookerIdentityId != null && bookerIdentityId !in ids) {
                invalidField("bookerIdentityId", "The booker must be one of the guests received")
            }
            if (allocations.map { it.roomId }.distinct().size != allocations.size) invalidField("rooms", "Room is repeated")
            work.execute {
                val booking = create.execute(command.booking.copy(roomIds = allocations.map { it.roomId }))
                if (command.applyEarlySurcharge == null) confirmEarlySurcharges(command.booking.accommodationId, booking)
                // One pass: every room is checked in together, and a case the screen walked is taken once for all of them.
                checkIn
                    .execute(
                        allocations.sortedBy { it.roomId }.map { allocation ->
                            val room = booking.rooms.single { it.roomId == allocation.roomId }
                            val people =
                                allocation.identityIds!!.map {
                                    CheckInPersonInput(
                                        it,
                                        null,
                                        null,
                                        null,
                                        null,
                                        null,
                                        null,
                                        null,
                                        null,
                                        null,
                                        null,
                                        guestId = if (it == bookerIdentityId) booking.booker.guestId else null,
                                    )
                                }
                            CheckInRoomCommand(
                                command.booking.accommodationId,
                                booking.id,
                                room.id,
                                allocation.roomId,
                                people,
                                code,
                                command.applyEarlySurcharge,
                                command.paymentMode,
                                processCaseId,
                            )
                        },
                    ).booking
            }
        }

    /**
     * The rooms' early check-in surcharges the clerk has to decide on (not auto-applied by policy): their total, or no
     * `amount` when the caller may not see one (decision I9), with the time they run from and how early the guest is.
     */
    private fun confirmEarlySurcharges(
        accommodationId: String,
        booking: BookingDetailResult,
    ) {
        val due =
            booking.rooms
                .map { early.execute(BookingRoomQuery(accommodationId, booking.id, it.id)) }
                .filter { !it.autoApplyToFolio && (it.amount == null || it.amount > 0) }
        val first = due.firstOrNull() ?: return
        val params =
            buildMap<String, Any> {
                first.scheduledCheckIn?.let { put(EarlySurchargeRule.SCHEDULED_CHECK_IN, it.toString()) }
                put(EarlySurchargeRule.EARLY_MINUTES, first.earlyMinutes)
                if (due.all { it.amount != null }) put(EarlySurchargeRule.AMOUNT, due.sumOf { it.amount ?: 0L })
            }
        conflict("Confirm the early check-in surcharge", EarlySurchargeRule.CONFIRM_REQUIRED, params)
    }

    private companion object {
        const val MAX_PROCESS_CASE_ID = 64
    }
}
