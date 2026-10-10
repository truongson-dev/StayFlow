package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.query.ReadRoomStayWindowsQuery
import com.diid.stayflow.booking.application.result.RoomStayWindowResult
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid

class ReadRoomStayWindowsService(
    private val repository: ReservationRepository,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
) : ReadRoomStayWindowsUseCase {
    override fun execute(query: ReadRoomStayWindowsQuery): List<RoomStayWindowResult> =
        boundary.execute {
            if (query.accommodationId.isBlank()) invalid("Accommodation identifier must not be blank")
            if (!query.to.isAfter(query.from)) invalid("Window end must be after its start")
            work.execute {
                repository
                    .overlapping(query.accommodationId, query.roomIds, query.from, query.to)
                    .map { RoomStayWindowResult(it.id, it.roomId, it.startsAt, it.expiresAt) }
            }
        }
}
