package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadAvailabilityUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.AvailabilityQuery
import com.diid.stayflow.booking.application.result.RoomAvailabilityResult

/** `GET /availability`: every room of the accommodation (or of one type) with the reasons it is not bookable. */
class ReadAvailabilityService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val catalog: BookingRoomCatalog,
    private val checker: RoomAvailabilityChecker,
    private val views: BookingViews,
) : ReadAvailabilityUseCase {
    override fun execute(query: AvailabilityQuery): List<RoomAvailabilityResult> =
        bookingOperation {
            val interval = stayInterval(query.checkIn, query.checkOut)
            val scope = access.requireAny(query.accommodationId, BookingPermission.BOOKING_READ, BookingPermission.STAY_CHECK_IN)
            work.execute {
                val typeId = query.roomTypeId?.trim()?.takeIf { it.isNotEmpty() }
                val rooms = catalog.rooms(scope.id, null).filter { typeId == null || it.roomTypeId == typeId }.sortedBy { it.roomCode }
                val states = views.businessStates(scope, null)
                checker.evaluate(scope, interval, rooms).map { verdict ->
                    RoomAvailabilityResult(
                        verdict.room.roomId,
                        verdict.room.roomCode,
                        verdict.room.roomTypeId,
                        verdict.room.statusCode,
                        verdict.available,
                        verdict.reasons.map { it.name },
                        states[verdict.room.roomId].orEmpty().map { it.name },
                    )
                }
            }
        }
}
