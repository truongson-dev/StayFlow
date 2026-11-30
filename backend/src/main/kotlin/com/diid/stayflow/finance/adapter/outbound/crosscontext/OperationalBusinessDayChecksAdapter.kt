package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadBusinessDayBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.query.ReadRoomStayWindowsQuery
import com.diid.stayflow.finance.application.port.outbound.BusinessDayIssue
import com.diid.stayflow.finance.application.port.outbound.FinanceBusinessDayChecks
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import java.time.Clock
import java.time.Instant

class OperationalBusinessDayChecksAdapter(
    private val bookings: ReadBusinessDayBookingFactsUseCase,
    private val rooms: ReadRoomAvailabilityFactsUseCase,
    private val stays: ReadRoomStayWindowsUseCase,
    private val clock: Clock,
) : FinanceBusinessDayChecks {
    override fun read(
        accommodationId: String,
        cutoff: Instant,
    ): List<BusinessDayIssue> =
        financeContext {
            val facts = bookings.execute(accommodationId, cutoff)
            val catalog = rooms.execute(RoomAvailabilityFactsQuery(accommodationId)).filter { it.isActive }
            val occupied = facts.occupiedRoomIds.toMutableSet()
            val now = clock.instant()
            if (catalog.isNotEmpty()) {
                occupied +=
                    stays
                        .execute(ReadRoomStayWindowsQuery(accommodationId, catalog.map { it.roomId }.toSet(), now, now.plusMillis(1)))
                        .filter { (it.startsAt == null || it.startsAt <= now) && now < it.expiresAt }
                        .map { it.roomId }
            }
            val issues = facts.issues.map { BusinessDayIssue(it.kind, it.bookingId, it.code) }.toMutableList()
            for (room in catalog) {
                if ((room.statusCode == "OCCUPIED" && room.roomId !in occupied) ||
                    (room.statusCode in setOf("READY", "DIRTY") && room.roomId in occupied)
                ) {
                    issues += BusinessDayIssue("roomOccupancy", room.roomId, room.roomCode)
                }
            }
            issues
        }
}
