package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadRoomBookingFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.result.InHouseBookingFactResult
import com.diid.stayflow.booking.application.result.RoomBookingFactResult
import com.diid.stayflow.booking.domain.model.RoomBusinessStates
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/** Claims of today's business day, as the tape chart reads them; in-house claims past check-out stay listed. */
class ReadRoomBookingFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val facts: BookingFactsReader,
    private val reservations: ReservationReportingReader,
) : ReadRoomBookingFactsUseCase {
    override fun execute(accommodationId: String): List<RoomBookingFactResult> =
        bookingOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                val today = scope.accommodation.today(scope.now)
                val claims =
                    bookings.claims(
                        scope.id,
                        null,
                        scope.accommodation.startOf(today),
                        scope.accommodation.startOf(today.plusDays(1)),
                        null,
                        scope.now,
                    )
                val codes =
                    facts
                        .find(scope.id, claims.filter { it.inHouse }.map { it.bookingId }.toSet())
                        .associate { it.id to it.code }
                val booked =
                    claims.groupBy { it.roomId }.map { (roomId, roomClaims) ->
                        RoomBookingFactResult(
                            roomId,
                            RoomBusinessStates.of(roomClaims, scope.accommodation, scope.now).map { it.name }.toSet(),
                            roomClaims.filter { it.inHouse }.map {
                                InHouseBookingFactResult(it.bookingId, codes[it.bookingId].orEmpty(), it.checkOutAt, it.overdue(scope.now))
                            },
                        )
                    }
                val native =
                    reservations
                        .inHouseAt(scope.id, scope.now)
                        .groupBy { it.roomId }
                        .map { (roomId, rows) ->
                            val states =
                                rows
                                    .flatMap { row ->
                                        if (!scope.now.isBefore(row.checkOutAt)) {
                                            listOf("OVERDUE")
                                        } else if (scope.accommodation.dateOf(row.checkOutAt) == today) {
                                            listOf("DEPARTING")
                                        } else {
                                            emptyList()
                                        }
                                    }.toSet()
                            RoomBookingFactResult(
                                roomId,
                                states,
                                rows.map { row ->
                                    InHouseBookingFactResult(null, row.code, row.checkOutAt, !scope.now.isBefore(row.checkOutAt), row.id)
                                },
                            )
                        }
                (booked + native)
                    .groupBy { it.roomId }
                    .map { (roomId, parts) ->
                        RoomBookingFactResult(roomId, parts.flatMap { it.businessStates }.toSet(), parts.flatMap { it.inHouse })
                    }.sortedBy { it.roomId }
            }
        }
}
