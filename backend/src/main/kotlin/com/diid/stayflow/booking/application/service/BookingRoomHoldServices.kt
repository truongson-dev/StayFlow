package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.HasBookingRoomHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingInHouseStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingOwnedStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomWithdrawalUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.BookingRoomHoldQuery
import com.diid.stayflow.booking.application.result.RoomWithdrawalResult
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/** Takes the room and room-type keys of [RoomAvailabilityChecker.lock]; an unknown room takes its room key only. */
class LockBookingRoomService(
    private val work: BookingUnitOfWork,
    private val catalog: BookingRoomCatalog,
    private val checker: RoomAvailabilityChecker,
) : LockBookingRoomUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
    ) = bookingOperation {
        work.execute {
            val types = catalog.rooms(accommodationId, setOf(roomId)).map { it.roomTypeId }
            checker.lock(accommodationId, listOf(roomId), types)
        }
    }
}

/** Contract 03 §3 availability seen from a Guest QR stay: the room's own rows, then its type's capacity (Q16). */
class HasBookingRoomHoldService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
    private val checker: RoomAvailabilityChecker,
) : HasBookingRoomHoldUseCase {
    override fun execute(query: BookingRoomHoldQuery): Boolean =
        bookingOperation {
            work.execute held@{
                if (!query.startsAt.isBefore(query.expiresAt)) return@held false
                val scope = access.system(query.accommodationId, write = false)
                val room = catalog.rooms(scope.id, setOf(query.roomId)).singleOrNull() ?: return@held false
                val interval = StayInterval(query.startsAt, query.expiresAt)
                val claims = bookings.claims(scope.id, setOf(room.roomId), interval.from, interval.to, null, scope.now)
                if (claims.any { it.blocks(interval, scope.now) }) return@held true
                // A room nobody can book (inactive, in maintenance) takes no sellable room from its type.
                if (!room.isActive || room.maintenance) return@held false
                val rooms = catalog.rooms(scope.id, null)
                checker.freeRooms(scope, room.roomTypeId, interval, rooms, null, query.reservationId) < 1
            }
        }
}

/** B13: the room's own live rows first, then its type's capacity from now on without it (Q16). */
class ReadRoomWithdrawalService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
    private val checker: RoomAvailabilityChecker,
) : ReadRoomWithdrawalUseCase {
    override fun execute(
        accommodationId: String,
        roomId: String,
    ): RoomWithdrawalResult? =
        bookingOperation {
            work.execute withdrawal@{
                val scope = access.system(accommodationId, write = false)
                val rooms = catalog.rooms(scope.id, null)
                val room = rooms.singleOrNull { it.roomId == roomId } ?: return@withdrawal null
                val interval = StayInterval(scope.now, RoomAvailabilityChecker.OPEN_END)
                val held =
                    bookings
                        .claims(
                            scope.id,
                            setOf(roomId),
                            interval.from,
                            interval.to,
                            null,
                            scope.now,
                        ).any { it.blocks(interval, scope.now) }
                RoomWithdrawalResult(
                    room.roomTypeId,
                    held,
                    if (held) null else checker.overflowWithout(scope, room.roomTypeId, roomId, rooms),
                )
            }
        }
}

class ReadBookingInHouseStayService(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
) : ReadBookingInHouseStayUseCase {
    override fun execute(
        accommodationId: String,
        reservationId: String,
    ): Boolean =
        accommodationId.isNotBlank() &&
            reservationId.isNotBlank() &&
            bookingOperation {
                work.execute { bookings.findStayRoom(accommodationId, reservationId)?.status == BookingRoomStatus.IN_HOUSE }
            }
}

class ReadBookingOwnedStaysService(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
) : ReadBookingOwnedStaysUseCase {
    override fun execute(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Set<String> =
        if (accommodationId.isBlank() || reservationIds.isEmpty()) {
            emptySet()
        } else {
            bookingOperation { work.execute { bookings.ownedStays(accommodationId, reservationIds) } }
        }
}
