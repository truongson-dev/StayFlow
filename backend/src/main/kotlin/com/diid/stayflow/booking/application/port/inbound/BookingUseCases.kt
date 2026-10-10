package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.CancelBookingCommand
import com.diid.stayflow.booking.application.command.ConfirmBookingCommand
import com.diid.stayflow.booking.application.command.CreateBookingCommand
import com.diid.stayflow.booking.application.command.CreateWalkInBookingCommand
import com.diid.stayflow.booking.application.command.ReinstateBookingCommand
import com.diid.stayflow.booking.application.command.ReinstateBookingRoomCommand
import com.diid.stayflow.booking.application.command.UpdateBookingCommand
import com.diid.stayflow.booking.application.query.AvailabilityQuery
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.query.ListBookingsQuery
import com.diid.stayflow.booking.application.query.TapeChartQuery
import com.diid.stayflow.booking.application.query.UnassignedRoomsQuery
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.application.result.BookingPageResult
import com.diid.stayflow.booking.application.result.RoomAvailabilityResult
import com.diid.stayflow.booking.application.result.TapeChartResult
import com.diid.stayflow.booking.application.result.UnassignedRoomListResult

// Actor-facing use cases: each resolves the current identity and authorizes it for the accommodation.

fun interface ListBookingsUseCase {
    fun execute(query: ListBookingsQuery): BookingPageResult
}

fun interface ReadBookingUseCase {
    fun execute(query: BookingQuery): BookingDetailResult
}

fun interface ReadAvailabilityUseCase {
    fun execute(query: AvailabilityQuery): List<RoomAvailabilityResult>
}

fun interface ReadTapeChartUseCase {
    fun execute(query: TapeChartQuery): TapeChartResult
}

fun interface ReadUnassignedRoomsUseCase {
    fun execute(query: UnassignedRoomsQuery): UnassignedRoomListResult
}

fun interface CreateBookingUseCase {
    fun execute(command: CreateBookingCommand): BookingDetailResult
}

fun interface CreateWalkInBookingUseCase {
    fun execute(command: CreateWalkInBookingCommand): BookingDetailResult
}

fun interface UpdateBookingUseCase {
    fun execute(command: UpdateBookingCommand): BookingDetailResult
}

fun interface ConfirmBookingUseCase {
    fun execute(command: ConfirmBookingCommand): BookingDetailResult
}

fun interface CancelBookingUseCase {
    fun execute(command: CancelBookingCommand): BookingDetailResult
}

/** NO_SHOW → CONFIRMED on the business date of the no-show while its rooms are still free (B36). */
fun interface ReinstateBookingUseCase {
    fun execute(command: ReinstateBookingCommand): BookingDetailResult
}

/** B79: a NO_SHOW room of a CHECKED_IN booking → PENDING on the business date of its no-show while its room is still free. */
fun interface ReinstateBookingRoomUseCase {
    fun execute(command: ReinstateBookingRoomCommand): BookingDetailResult
}
