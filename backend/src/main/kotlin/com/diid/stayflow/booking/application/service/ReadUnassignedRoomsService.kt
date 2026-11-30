package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadUnassignedRoomsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.UnassignedRoomsQuery
import com.diid.stayflow.booking.application.result.TapeChartSegmentResult
import com.diid.stayflow.booking.application.result.UnassignedRoomListResult
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * `GET /unassigned-rooms`: every booking row still without a room that is yet to be handled, whatever week the tape chart
 * shows and whatever its filters are: a live row (PENDING or IN_HOUSE, so charged and not closed) of a HOLD, CONFIRMED or
 * CHECKED_IN booking, earliest check-in first. No date bound: a stay past its check-out that the no-show or hold-expiry
 * job has not closed yet is still waiting for the desk and is listed until the job closes it.
 * Each row is named like its tape chart bar ([BookingViews.stayNames]: the room's occupant, else the booker, `ANONYMISED`
 * once purged, `NONE` when no name was entered) and carries its own room status, never the booking's. The result is capped
 * at [MAX_ROWS]; `total` counts every waiting row.
 */
class ReadUnassignedRoomsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val views: BookingViews,
) : ReadUnassignedRoomsUseCase {
    override fun execute(query: UnassignedRoomsQuery): UnassignedRoomListResult =
        bookingOperation {
            val scope = access.require(query.accommodationId, BookingPermission.BOOKING_READ)
            work.execute {
                val waiting = bookings.unassigned(scope.id, STATUSES, MAX_ROWS)
                val names = views.stayNames(scope, waiting.items.map { it.booking }.distinctBy { it.id }, waiting.items.map { it.room })
                UnassignedRoomListResult(
                    waiting.total,
                    waiting.items.map { (booking, room) ->
                        val name = names.getValue(room.id)
                        TapeChartSegmentResult(
                            booking.id,
                            room.id,
                            booking.code,
                            name.name,
                            room.roomTypeId,
                            booking.checkInAt,
                            booking.checkOutAt,
                            booking.status.name,
                            room.status.name,
                            name.source.name,
                        )
                    },
                )
            }
        }

    private companion object {
        const val MAX_ROWS = 200
        val STATUSES = BookingStatus.entries.filter { it.holdsRooms }.toSet()
    }
}
