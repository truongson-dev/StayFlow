package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeAvailabilityFactsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStaySchedule
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.RoomTypeAvailabilityFact
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.StayInterval
import java.time.LocalDate

/** Guest-facing counts use the same peak-capacity engine as native booking writes, including unassigned holds. */
class ReadRoomTypeAvailabilityFactsService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val catalog: BookingRoomCatalog,
    private val checker: RoomAvailabilityChecker,
    private val schedule: BookingStaySchedule,
) : ReadRoomTypeAvailabilityFactsUseCase {
    override fun execute(
        accommodationId: String,
        checkInDate: LocalDate,
        checkOutDate: LocalDate,
    ): List<RoomTypeAvailabilityFact>? =
        bookingOperation {
            work.execute {
                val scope = access.system(accommodationId, write = false)
                if (checkInDate.isBefore(scope.accommodation.today(scope.now))) {
                    invalidField("checkInDate", "checkInDate must not be in the past")
                }
                if (!checkOutDate.isAfter(checkInDate)) invalidField("checkOutDate", "checkOutDate must be after checkInDate")
                if (!scope.accommodation.native) return@execute null
                val times = schedule.read(scope.id)
                val plannedArrival = checkInDate.atTime(times.checkIn).atZone(scope.accommodation.zone).toInstant()
                val departure = checkOutDate.atTime(times.checkOut).atZone(scope.accommodation.zone).toInstant()
                val interval = StayInterval(maxOf(plannedArrival, scope.now), departure)
                val rooms = catalog.rooms(scope.id, null)
                catalog.roomTypes(scope.id).filter { it.isActive }.map { type ->
                    RoomTypeAvailabilityFact(type.id, maxOf(0, checker.freeRooms(scope, type.id, interval, rooms, null, null)))
                }
            }
        }
}
