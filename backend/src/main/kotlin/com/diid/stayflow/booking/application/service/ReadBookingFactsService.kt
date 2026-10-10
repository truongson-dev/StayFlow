package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.BookingFactsQuery
import com.diid.stayflow.booking.application.result.BookingFactResult
import com.diid.stayflow.booking.domain.exception.invalidField

class ReadBookingFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingFactsReader,
) : ReadBookingFactsUseCase {
    override fun execute(query: BookingFactsQuery): List<BookingFactResult> =
        bookingOperation {
            if (query.bookingIds.size > MAX_IDS) invalidField("bookingIds", "At most $MAX_IDS bookings can be read at once")
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                if (query.bookingIds.isEmpty()) return@execute emptyList()
                val admissions = bookings.admissions(scope.id, query.bookingIds)
                bookings.find(scope.id, query.bookingIds).map {
                    BookingFactResult(
                        it.id,
                        it.code,
                        it.status,
                        it.source,
                        it.bookerGuestId,
                        it.checkInAt,
                        it.checkOutAt,
                        it.nights(admissions[it.id].orEmpty(), scope.accommodation),
                        it.createdAt,
                    )
                }
            }
        }

    private companion object {
        const val MAX_IDS = 500
    }
}
