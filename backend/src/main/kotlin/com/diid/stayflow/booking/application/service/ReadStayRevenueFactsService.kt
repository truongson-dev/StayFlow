package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadStayRevenueFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.StayRevenueFactResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.OccupancyBooking
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.OccupancyCalculator
import java.time.temporal.ChronoUnit

class ReadStayRevenueFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val reservations: ReservationReportingReader,
) : ReadStayRevenueFactsUseCase {
    override fun execute(query: OccupancyFactsQuery): List<StayRevenueFactResult> =
        bookingOperation {
            if (query.to.isBefore(query.from)) invalidField("to", "to must not be before from")
            if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalidField("to", "At most $MAX_DAYS days")
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val touched =
                    bookings
                        .activity(
                            scope.id,
                            scope.accommodation.startOf(query.from),
                            scope.accommodation.startOf(query.to.plusDays(1)),
                            query.from,
                            query.to,
                        ).associateBy { it.id }
                val booked =
                    bookings
                        .rooms(scope.id, touched.keys)
                        .flatMap { row ->
                            val booking = touched[row.bookingId] ?: return@flatMap emptyList()
                            val fact =
                                OccupancyBooking(
                                    booking.status,
                                    booking.checkInAt,
                                    booking.checkOutAt,
                                    booking.checkedInAt,
                                    booking.checkedOutAt,
                                    booking.cancelledAt,
                                    booking.noShowAt,
                                    emptyList(),
                                )
                            // A row that moved rooms (B39) earns each night for the type that hosted it.
                            row.byRoomType().flatMap { (roomTypeId, part) ->
                                OccupancyCalculator
                                    .soldRevenue(fact, part, scope.accommodation)
                                    .map { StayRevenueFactResult(row.bookingId, roomTypeId, it.date, it.amount) }
                            }
                        }
                val native =
                    reservations
                        .activity(
                            scope.id,
                            scope.accommodation.startOf(query.from),
                            scope.accommodation.startOf(query.to.plusDays(1)),
                        ).flatMap { row ->
                            row.byRoomType().flatMap { (typeId, part) ->
                                OccupancyCalculator
                                    .soldRevenue(row.occupancy(), part, scope.accommodation)
                                    .map { StayRevenueFactResult(null, typeId, it.date, it.amount, row.id) }
                            }
                        }
                (booked + native).sortedWith(compareBy({ it.bookingId ?: it.reservationId }, { it.date }, { it.roomTypeId }))
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
    }
}
