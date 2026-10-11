package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.MarkRoomReadyUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.task.application.port.outbound.TaskRooms

/** Property owns room status; a room it can no longer find is left alone, the cleaning still completes. */
class PropertyTaskRoomsAdapter(
    private val ready: MarkRoomReadyUseCase,
    private val rooms: ReadScopedRoomContextUseCase,
) : TaskRooms {
    override fun lock(
        accommodationId: String,
        roomId: String,
    ) {
        taskContext { rooms.execute(accommodationId, roomId, true) }
    }

    override fun cleaned(
        accommodationId: String,
        roomId: String,
        expectedGeneration: Long?,
    ) {
        taskContext { ready.execute(accommodationId, roomId, expectedGeneration) }
    }
}
