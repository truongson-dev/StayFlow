package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.LockStayHousekeepingUseCase
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.task.application.port.outbound.TaskStayHousekeeping
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind

class BookingTaskStayHousekeepingAdapter(
    private val stays: LockStayHousekeepingUseCase,
) : TaskStayHousekeeping {
    override fun requireWorkAllowed(
        accommodationId: String,
        reservationId: String,
        roomId: String,
    ) = taskContext {
        try {
            stays.execute(accommodationId, reservationId, roomId)
        } catch (failure: BookingOperationException) {
            if (failure.kind != BookingOperationFailureKind.CONFLICT) throw failure
            throw TaskOperationException(
                "TASK_STALE_VERSION",
                TaskOperationFailureKind.CONFLICT,
                "Stay changed; refresh the task before continuing",
            )
        }
    }
}
