package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadReservationHistoryCoverageUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.query.OverdueStayFactsQuery
import com.diid.stayflow.booking.application.result.ReservationHistoryCoverageResult

class ReadReservationHistoryCoverageService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val history: ReservationHistoryReader,
) : ReadReservationHistoryCoverageUseCase {
    override fun execute(query: OverdueStayFactsQuery) =
        bookingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val coverage = history.coverageAt(scope.id, query.at)
                ReservationHistoryCoverageResult(coverage.complete, coverage.knownFrom)
            }
        }
}
