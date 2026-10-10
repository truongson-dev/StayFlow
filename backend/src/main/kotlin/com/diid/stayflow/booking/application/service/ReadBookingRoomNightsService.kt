package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadBookingRoomNightsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.BookingRoomNightsResult
import com.diid.stayflow.booking.application.result.RoomNightResult
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/** A night slept before a room move (B39) names the room and type that hosted it; the others the row's own. */
class ReadBookingRoomNightsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
) : ReadBookingRoomNightsUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ): List<BookingRoomNightsResult> =
        bookingOperation {
            if (bookingId.isBlank()) return@bookingOperation emptyList()
            work.execute {
                val scope = access.system(accommodationId, write = false)
                val rows = bookings.rooms(scope.id, listOf(bookingId))
                if (rows.isEmpty()) return@execute emptyList()
                val roomIds = rows.flatMap { row -> row.pricedDates.mapNotNull { it.roomId } + listOfNotNull(row.roomId) }.toSet()
                val codes = if (roomIds.isEmpty()) emptyMap() else catalog.rooms(scope.id, roomIds).associate { it.roomId to it.roomCode }
                val types = catalog.roomTypes(scope.id).associate { it.id to it.name }
                rows.map { row ->
                    BookingRoomNightsResult(
                        row.id,
                        row.ratePlan.name,
                        row.roomTotal,
                        row.pricedDates.sortedBy { it.date }.map { night ->
                            val typeId = night.roomTypeOf(row)
                            RoomNightResult(
                                night.date,
                                night.amount,
                                types[typeId] ?: typeId,
                                (night.roomId ?: row.roomId)?.let(codes::get),
                            )
                        },
                    )
                }
            }
        }
}
