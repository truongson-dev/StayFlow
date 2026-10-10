package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadOverdueStayFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.query.OverdueStayFactsQuery
import com.diid.stayflow.booking.application.result.OverdueStayFactResult

/** Room and accepted deadline as known at the historical cutoff, independent of later extensions and moves. */
class ReadOverdueStayFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val facts: BookingFactsReader,
    private val history: ReservationHistoryReader,
) : ReadOverdueStayFactsUseCase {
    override fun execute(query: OverdueStayFactsQuery): List<OverdueStayFactResult> =
        bookingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val overdue = history.inHouseAt(scope.id, query.at).filter { !query.at.isBefore(it.expiresAt) }
                val codes =
                    overdue
                        .mapNotNull { it.bookingId }
                        .toSet()
                        .sorted()
                        .chunked(500)
                        .flatMap {
                            facts.find(scope.id, it)
                        }.associate { it.id to it.code }
                overdue.map { stay ->
                    OverdueStayFactResult(
                        stay.roomId,
                        stay.bookingId,
                        stay.bookingId?.let { codes[it].orEmpty() } ?: stay.code.orEmpty(),
                        stay.expiresAt,
                        stay.reservationId,
                        stay.code,
                    )
                }
            }
        }
}
