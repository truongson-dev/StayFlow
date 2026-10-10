package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.task.application.port.outbound.TaskProperty
import com.diid.stayflow.task.domain.model.TaskAccommodation
import com.diid.stayflow.task.domain.model.TaskRoom

class PropertyTaskAdapter(
    private val accommodations: ReadAccommodationContextUseCase,
    private val rooms: ReadScopedRoomContextUseCase,
) : TaskProperty {
    override fun accommodation(scope: String) =
        taskContext {
            accommodations.execute(scope)?.let {
                TaskAccommodation(
                    it.id,
                    it.ownerId,
                    it.status == "active" && it.deletedAt == null,
                )
            }
        }

    override fun room(
        scope: String,
        id: String,
    ) = taskContext {
        rooms.execute(scope, id)?.let { TaskRoom(it.id, it.accommodationId, it.isActive, it.code, it.statusGeneration) }
    }
}
