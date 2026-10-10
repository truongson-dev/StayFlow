package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ConfirmPaidHoldUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * Any payment confirms a HOLD, so the guest who paid cannot lose the room. It joins the payment's transaction and
 * locks the booking before the folio, as a cancel does. A booking no longer on hold leaves the decision to Billing.
 */
class ConfirmPaidHoldService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val journal: BookingJournal,
    private val guests: BookingGuestNotices,
) : ConfirmPaidHoldUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ): Boolean =
        bookingOperation {
            val scope = access.system(accommodationId, write = true)
            work.execute {
                val current = bookings.find(scope.id, bookingId, lock = true) ?: missing()
                when {
                    current.status != BookingStatus.HOLD -> {
                        true
                    }

                    current.holdExpired(scope.now) -> {
                        false
                    }

                    else -> {
                        val next = current.confirm(scope.now)
                        journal.save(next)
                        val detail = mapOf("from" to current.status.name, "to" to next.status.name)
                        journal.record(scope, next, BookingHistoryAction.CONFIRMED, detail)
                        guests.confirmed(scope, next)
                        true
                    }
                }
            }
        }
}
