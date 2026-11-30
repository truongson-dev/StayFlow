package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.OccupancyFactResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.OccupancyBooking
import com.diid.stayflow.booking.domain.model.OccupancyRoom
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.BookingStayReporting
import com.diid.stayflow.booking.domain.service.OccupancyCalculator
import java.time.temporal.ChronoUnit

class ReadOccupancyFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val reservations: ReservationReportingReader,
    private val factsReader: BookingFactsReader,
) : ReadOccupancyFactsUseCase {
    override fun execute(query: OccupancyFactsQuery): List<OccupancyFactResult> =
        bookingOperation {
            if (query.to.isBefore(query.from)) invalidField("to", "to must not be before from")
            if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalidField("to", "At most $MAX_DAYS days")
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val touched =
                    bookings.activity(
                        scope.id,
                        scope.accommodation.startOf(query.from),
                        scope.accommodation.startOf(query.to.plusDays(1)),
                        query.from,
                        query.to,
                    )
                val rows = bookings.rooms(scope.id, touched.map { it.id }).groupBy { it.bookingId }
                val admissions = factsReader.admissions(scope.id, touched.map { it.id })
                val facts =
                    touched.map { booking ->
                        val actual =
                            BookingStayReporting.summarize(
                                admissions[booking.id].orEmpty(),
                                booking.checkOutAt,
                                scope.accommodation,
                            )
                        OccupancyBooking(
                            booking.status,
                            booking.checkInAt,
                            booking.checkOutAt,
                            actual?.firstArrival ?: booking.checkedInAt,
                            actual?.finalDeparture ?: actual?.departure ?: booking.checkedOutAt,
                            booking.cancelledAt,
                            booking.noShowAt,
                            rows[booking.id].orEmpty().map {
                                OccupancyRoom(
                                    it.status,
                                    it.roomTotal,
                                    it.ratePlan,
                                    it.pricedDates,
                                    it.roomId,
                                )
                            },
                        )
                    }
                val native =
                    reservations.activity(
                        scope.id,
                        scope.accommodation.startOf(query.from),
                        scope.accommodation.startOf(query.to.plusDays(1)),
                    )
                OccupancyCalculator.days(facts + native.map { it.occupancy() }, query.from, query.to, scope.accommodation).map {
                    OccupancyFactResult(
                        it.date,
                        it.roomNightsSold,
                        it.roomRevenueSold,
                        it.roomNightsConfirmed,
                        it.roomRevenueConfirmed,
                        it.arrivals,
                        it.departures,
                        it.cancellations,
                        it.noShows,
                        it.dayUseSold,
                        it.dayUseRevenue,
                    )
                }
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
    }
}
