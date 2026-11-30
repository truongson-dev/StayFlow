package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.ListBookingsQuery
import com.diid.stayflow.booking.application.result.BookingPageResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.BookingSearch
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/** `GET /bookings`; `guestId` also answers a guest's stays (decision I3). */
class ListBookingsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val guests: BookingGuests,
    private val views: BookingViews,
) : ListBookingsUseCase {
    override fun execute(query: ListBookingsQuery): BookingPageResult =
        bookingOperation {
            if (query.page < 0) invalidField("page", "page must not be negative")
            if (query.size !in 1..MAX_SIZE) invalidField("size", "size must be between 1 and $MAX_SIZE")
            if (query.from != null && query.to != null && query.to.isBefore(query.from)) invalidField("to", "to must not be before from")
            val status = query.status?.let { BookingStatus.parse(it, "status") }
            val source = query.source?.let { BookingSource.parse(it, "source") }
            val text = query.q?.trim()?.takeIf { it.isNotEmpty() }
            if (text != null && text.length > MAX_TEXT) invalidField("q", "q is too long")
            val scope = access.require(query.accommodationId, BookingPermission.BOOKING_READ)
            work.execute {
                val search =
                    BookingSearch(
                        status,
                        source,
                        query.from?.let { scope.accommodation.startOf(it) },
                        query.to?.let { scope.accommodation.startOf(it.plusDays(1)) },
                        query.guestId?.trim()?.takeIf { it.isNotEmpty() },
                        text,
                        text?.let { guests.search(scope.id, it, MAX_BOOKERS) }.orEmpty(),
                        query.page,
                        query.size,
                        query.guestId
                            ?.trim()
                            ?.takeIf { it.isNotEmpty() }
                            ?.let { guests.bookingIds(scope.id, it) }
                            .orEmpty(),
                        scope.now.takeIf { query.includeOverdue },
                        query.checkoutPending,
                        query.roomTypeId?.trim()?.takeIf { it.isNotEmpty() },
                    )
                val page = bookings.search(scope.id, search)
                BookingPageResult(views.summaries(scope, page.items), query.page, query.size, page.hasNext)
            }
        }

    private companion object {
        const val MAX_SIZE = 100
        const val MAX_TEXT = 100
        const val MAX_BOOKERS = 500
    }
}
