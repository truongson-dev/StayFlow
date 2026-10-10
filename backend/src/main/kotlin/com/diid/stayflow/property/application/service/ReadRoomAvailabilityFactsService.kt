package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.property.application.result.RoomActivePeriodResult
import com.diid.stayflow.property.application.result.RoomAvailabilityFactResult
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class ReadRoomAvailabilityFactsService(
    private val work: PropertyUnitOfWork,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
) : ReadRoomAvailabilityFactsUseCase {
    override fun execute(query: RoomAvailabilityFactsQuery): List<RoomAvailabilityFactResult> {
        if (query.accommodationId.isBlank()) invalid("Accommodation identifier must not be blank")
        if (query.roomIds?.isEmpty() == true) return emptyList()
        return work.execute {
            val scope = query.accommodationId
            val codes = statuses.list(scope, null, 0, Int.MAX_VALUE).associate { it.id to it.code }
            val history = rooms.capacityHistory(scope)
            rooms
                .list(scope, null, 0, Int.MAX_VALUE)
                .filter { query.roomIds == null || it.id in query.roomIds }
                .map { room ->
                    val past = history[room.id]
                    RoomAvailabilityFactResult(
                        room.id,
                        room.code,
                        room.roomTypeId,
                        room.floorId,
                        room.isActive,
                        codes.getValue(room.roomStatusId),
                        room.createdAt,
                        past?.knownFrom,
                        past?.periods.orEmpty().map { RoomActivePeriodResult(it.startedAt, it.endedAt) },
                    )
                }
        }
    }
}
