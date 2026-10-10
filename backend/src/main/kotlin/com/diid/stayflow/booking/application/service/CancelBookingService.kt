package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CancelBookingCommand
import com.diid.stayflow.booking.application.port.inbound.CancelBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.requiredText
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * Cancels a HOLD or CONFIRMED booking even when it has payments (decision C1): rows are cancelled, the voucher released
 * and the folio cancelled. All money paid is kept, at any time, and nothing more is charged.
 */
class CancelBookingService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val views: BookingViews,
    private val guests: BookingGuestNotices,
) : CancelBookingUseCase {
    override fun execute(command: CancelBookingCommand): BookingDetailResult =
        bookingOperation {
            val reason = requiredText(command.reason, "reason", Booking.NOTE_MAX)
            val scope = access.require(command.accommodationId, BookingPermission.BOOKING_CANCEL, write = true)
            work.execute {
                val current = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                val next = current.cancel(reason, scope.now)
                desk.close(scope, current, next, BookingHistoryAction.CANCELLED, true) { mapOf("cancellationFee" to it) }
                guests.cancelled(scope, next)
            }
            views.detail(scope, command.bookingId)
        }
}
