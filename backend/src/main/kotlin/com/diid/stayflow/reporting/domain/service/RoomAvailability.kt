package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.OutOfOrderFact
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.RoomFact
import java.time.LocalDate

/**
 * B57 rooms available for sale per business date, as OPERA and STR count them: active rooms less the active rooms out
 * of order (MAINTENANCE) at the end of that date. A room out of order only during the day is still available.
 */
object RoomAvailability {
    fun available(
        dates: List<LocalDate>,
        rooms: List<RoomFact>,
        outOfOrder: List<OutOfOrderFact>,
        accommodation: ReportingAccommodation,
    ): Map<LocalDate, Long?> =
        dates.associateWith { date ->
            val end = accommodation.endOf(date)
            val existed = rooms.filter { !it.createdAt.isAfter(end) }
            if (existed.any { it.capacityKnownFrom == null || it.capacityKnownFrom.isAfter(end) }) {
                null
            } else {
                val active =
                    existed
                        .filter { room ->
                            room.activePeriods.any {
                                !it.startedAt.isAfter(end) && (it.endedAt == null || it.endedAt.isAfter(end))
                            }
                        }.map { it.id }
                        .toSet()
                val down =
                    outOfOrder.filter {
                        it.roomId in active && !it.startedAt.isAfter(end) &&
                            (it.endedAt == null || it.endedAt.isAfter(end))
                    }
                (active.size - down.map { it.roomId }.toSet().size).toLong()
            }
        }
}
