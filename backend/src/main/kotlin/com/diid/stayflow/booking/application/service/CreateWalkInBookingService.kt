package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CreateWalkInBookingCommand
import com.diid.stayflow.booking.application.port.inbound.CreateWalkInBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.BookingInvalidInputReason
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.optionalText

/**
 * `POST /bookings/walk-in`: CONFIRMED, source WALKIN, check-in now and every room READY; needs `booking.booking.create`
 * and `booking.stay.check_in` because the room check-in follows at once. Every room takes the walk-in's rate plan, DAY
 * when none is sent; pricing rules the plan as for any booking (CI-06, OPERA Cloud's rate code on a walk-in).
 */
class CreateWalkInBookingService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val desk: BookingDesk,
    private val views: BookingViews,
) : CreateWalkInBookingUseCase {
    override fun execute(command: CreateWalkInBookingCommand): BookingDetailResult =
        bookingOperation {
            val roomIds = command.roomIds ?: invalidField("rooms", "rooms is required")
            val plan = command.ratePlan?.let { RatePlan.parse(it, "ratePlan") } ?: RatePlan.DAY
            val rooms =
                roomIds.mapIndexed { index, roomId ->
                    val field = "rooms[$index]"
                    if (roomId.isNullOrBlank()) invalidField("$field.roomId", "$field.roomId is required")
                    RoomRequest(field, null, null, roomId, plan.name)
                }
            val checkOut =
                command.checkOut ?: invalidField("checkOut", "checkOut is required", BookingInvalidInputReason.CHECK_OUT_REQUIRED)
            val note = optionalText(command.note, "note", Booking.NOTE_MAX)
            val scope =
                access.require(
                    command.accommodationId,
                    BookingPermission.BOOKING_CREATE,
                    BookingPermission.STAY_CHECK_IN,
                    write = true,
                )
            val request =
                NewBooking(
                    command.bookerGuestId,
                    command.booker,
                    BookingSource.WALKIN,
                    BookingStatus.CONFIRMED,
                    stayInterval(scope.now, checkOut),
                    rooms,
                    null,
                    note,
                )
            val id = work.execute { desk.open(scope, request, requireReady = true) }
            views.detail(scope, id)
        }
}
