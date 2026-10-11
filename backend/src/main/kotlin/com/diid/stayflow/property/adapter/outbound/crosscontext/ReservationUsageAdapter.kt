package com.diid.stayflow.property.adapter.outbound.crosscontext
import com.diid.stayflow.booking.application.port.inbound.HasActiveRoomReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.LockBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomWithdrawalUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyReservations
import com.diid.stayflow.property.domain.model.RoomWithdrawal
import java.time.Instant

class ReservationUsageAdapter(
    private val reservations: HasActiveRoomReservationUseCase,
    private val locks: LockBookingRoomUseCase,
    private val withdrawals: ReadRoomWithdrawalUseCase,
    private val roomBookings: ReadRoomBookingFactsUseCase,
) : PropertyReservations {
    override fun hasUnexpiredReservation(
        roomId: String,
        at: Instant,
    ) = reservations.execute(roomId, at)

    override fun lockRoom(
        accommodationId: String,
        roomId: String,
    ) = locks.execute(accommodationId, roomId)

    override fun withdrawal(
        accommodationId: String,
        roomId: String,
    ) = withdrawals.execute(accommodationId, roomId)?.let { RoomWithdrawal(it.roomTypeId, it.held, it.overflowAt) }

    override fun inHouse(
        accommodationId: String,
        roomId: String,
    ) = roomBookings.execute(accommodationId).any { it.roomId == roomId && it.inHouse.isNotEmpty() }
}
