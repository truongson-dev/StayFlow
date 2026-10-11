package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.task.application.command.CreateCheckoutTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutTaskUseCase
import com.diid.stayflow.task.application.result.TaskOperationException

class TaskCheckoutAdapter(
    private val create: CreateCheckoutTaskUseCase,
) : ReservationCheckoutTasks {
    override fun create(
        accommodationId: String,
        roomId: String,
    ): String {
        try {
            return create.execute(CreateCheckoutTaskCommand(accommodationId, roomId, "Dọn phòng sau khi khách trả phòng.")).id
        } catch (failure: TaskOperationException) {
            throw ReservationFailure(
                "CHECKOUT_TASK_UNAVAILABLE",
                ReservationFailureKind.UNAVAILABLE,
                "Could not create checkout cleaning task",
            )
        }
    }
}
