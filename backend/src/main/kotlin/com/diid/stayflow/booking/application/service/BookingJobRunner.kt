package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingJobFailures
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.domain.model.BookingJobCandidate
import com.diid.stayflow.booking.domain.model.BookingJobCursor
import java.time.Clock
import java.time.Instant

/**
 * Scans due bookings of every accommodation in keyset pages at one fixed instant and handles each in its own
 * transaction, so one failing booking neither blocks nor rolls back the others.
 */
class BookingJobRunner(
    private val work: BookingUnitOfWork,
    private val failures: BookingJobFailures,
    private val clock: Clock,
) {
    fun run(
        job: String,
        scan: (Instant, BookingJobCursor?, Int) -> List<BookingJobCandidate>,
        handle: (BookingJobCandidate) -> Boolean,
    ): Int {
        val now = clock.instant()
        var cursor: BookingJobCursor? = null
        var handled = 0
        while (true) {
            val page = work.execute { scan(now, cursor, PAGE_SIZE) }
            for (candidate in page) {
                try {
                    if (work.execute { bookingOperation { handle(candidate) } }) handled++
                } catch (failure: RuntimeException) {
                    failures.report(job, candidate.id, failure)
                }
            }
            if (page.size < PAGE_SIZE) return handled
            cursor = page.last().cursor()
        }
    }

    private companion object {
        const val PAGE_SIZE = 100
    }
}
