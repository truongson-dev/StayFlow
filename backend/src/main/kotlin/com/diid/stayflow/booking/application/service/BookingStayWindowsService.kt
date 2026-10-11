package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.application.query.ReadRoomStayWindowsQuery
import com.diid.stayflow.booking.domain.model.StayWindow
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import java.time.Clock
import java.time.Instant

class BookingStayWindowsService(
    private val windows: ReadRoomStayWindowsUseCase,
    private val managed: ManagedReservationRepository,
    private val clock: Clock,
) : BookingStayWindows {
    override fun overlapping(
        accommodationId: String,
        roomIds: Set<String>,
        from: Instant,
        to: Instant,
    ): List<StayWindow> =
        bookingStayOperation {
            val planned =
                windows.execute(ReadRoomStayWindowsQuery(accommodationId, roomIds, from, to)).map {
                    StayWindow(it.reservationId, it.roomId, it.startsAt, it.expiresAt)
                }
            val overdue =
                managed.overdueWindows(accommodationId, roomIds, clock.instant()).map {
                    it.copy(expiresAt = RoomAvailabilityChecker.OPEN_END)
                }
            (overdue + planned).distinctBy { it.reservationId }
        }
}
