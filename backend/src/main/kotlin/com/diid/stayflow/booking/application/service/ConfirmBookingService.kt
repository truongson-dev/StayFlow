package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ConfirmBookingCommand
import com.diid.stayflow.booking.application.port.inbound.ConfirmBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/** HOLD → CONFIRMED before the hold expires; the rooms are already held, so nothing is re-checked. */
class ConfirmBookingService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val views: BookingViews,
    private val guests: BookingGuestNotices,
) : ConfirmBookingUseCase {
    override fun execute(command: ConfirmBookingCommand): BookingDetailResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.BOOKING_UPDATE, write = true)
            work.execute {
                val current = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
                val next = current.confirm(scope.now)
                desk.save(next)
                desk.record(scope, next, BookingHistoryAction.CONFIRMED, mapOf("from" to current.status.name, "to" to next.status.name))
                guests.confirmed(scope, next)
            }
            views.detail(scope, command.bookingId)
        }
}
