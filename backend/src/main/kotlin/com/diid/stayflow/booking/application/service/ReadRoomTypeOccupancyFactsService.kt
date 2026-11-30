package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.query.OccupancyFactsQuery
import com.diid.stayflow.booking.application.result.RoomTypeOccupancyFactResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.OccupancyBooking
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.OccupancyCalculator
import java.time.temporal.ChronoUnit

/**
 * Runs [OccupancyCalculator] once per room type so the split of each room total stays the one of contract 08 §1. A row
 * that moved rooms (B39) counts each night for the type that hosted it ([com.diid.stayflow.booking.domain.model.BookingRoom.byRoomType]).
 */
class ReadRoomTypeOccupancyFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val reservations: ReservationReportingReader,
) : ReadRoomTypeOccupancyFactsUseCase {
    override fun execute(query: OccupancyFactsQuery): List<RoomTypeOccupancyFactResult> =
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
                val byId = touched.associateBy { it.id }
                val booked =
                    bookings
                        .rooms(scope.id, byId.keys)
                        .flatMap { row -> row.byRoomType().map { (roomTypeId, part) -> Triple(roomTypeId, row.bookingId, part) } }
                        .groupBy { it.first }
                        .map { (roomTypeId, rows) ->
                            val facts =
                                rows.groupBy { it.second }.mapNotNull { (bookingId, bookingRows) ->
                                    val booking = byId[bookingId] ?: return@mapNotNull null
                                    OccupancyBooking(
                                        booking.status,
                                        booking.checkInAt,
                                        booking.checkOutAt,
                                        booking.checkedInAt,
                                        booking.checkedOutAt,
                                        booking.cancelledAt,
                                        booking.noShowAt,
                                        bookingRows.map { it.third },
                                    )
                                }
                            roomTypeId to facts
                        }
                val native =
                    reservations
                        .activity(
                            scope.id,
                            scope.accommodation.startOf(query.from),
                            scope.accommodation.startOf(query.to.plusDays(1)),
                        ).flatMap { row -> row.byRoomType().map { (typeId, part) -> typeId to listOf(row.occupancy(listOf(part))) } }
                (booked + native)
                    .groupBy({ it.first }, { it.second })
                    .map { (typeId, groups) ->
                        val days = OccupancyCalculator.days(groups.flatten(), query.from, query.to, scope.accommodation)
                        RoomTypeOccupancyFactResult(typeId, days.sumOf { it.roomNightsSold }, days.sumOf { it.roomRevenueSold })
                    }.filter { it.roomNightsSold > 0 }
                    .sortedBy { it.roomTypeId }
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
    }
}
