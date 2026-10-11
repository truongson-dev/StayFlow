package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.query.ReadRoomStayWindowsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingStays
import java.time.Instant

class ReservationReportingAdapter(
    private val windows: ReadRoomStayWindowsUseCase,
) : ReportingStays {
    override fun roomsWithStay(
        accommodationId: String,
        roomIds: Set<String>,
        at: Instant,
    ): Set<String> {
        // The reservation port reads every room for an empty set; no room asked means no room answered.
        if (roomIds.isEmpty()) return emptySet()
        return reportingContext {
            windows
                .execute(ReadRoomStayWindowsQuery(accommodationId, roomIds, at, at.plusMillis(1)))
                .filter { (it.startsAt == null || !at.isBefore(it.startsAt)) && at.isBefore(it.expiresAt) }
                .map { it.roomId }
                .toSet()
        }
    }
}
