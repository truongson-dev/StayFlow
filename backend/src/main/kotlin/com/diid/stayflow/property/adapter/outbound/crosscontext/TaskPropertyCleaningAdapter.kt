package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.task.application.command.ReconcileRoomCleaningCommand
import com.diid.stayflow.task.application.port.inbound.ReconcileRoomCleaningUseCase
import com.diid.stayflow.task.application.result.TaskOperationException

class TaskPropertyCleaningAdapter(
    private val tasks: ReconcileRoomCleaningUseCase,
) : PropertyCleaningTasks {
    override fun reconcile(
        scope: String,
        roomId: String,
        targetStatus: String,
        actor: PropertyActor,
        reason: String,
    ) {
        try {
            tasks.execute(ReconcileRoomCleaningCommand(scope, roomId, targetStatus, actor.kind.name, actor.id, reason))
        } catch (failure: TaskOperationException) {
            if (failure.code == "TASK_INSPECTION_REQUIRED") {
                throw PropertyFailure(
                    "PROPERTY_ROOM_INSPECTION_REQUIRED",
                    PropertyFailureKind.CONFLICT,
                    "Complete the pending room inspection first",
                )
            }
            throw PropertyFailure("PROPERTY_CLEANING_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE, "Could not update cleaning work")
        }
    }
}
