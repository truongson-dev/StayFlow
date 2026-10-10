package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.task.application.port.outbound.TaskReservationAccess
import com.diid.stayflow.task.domain.model.TaskReservation

class ReservationTaskAdapter(
    private val reservations: ReadReservationAccessUseCase,
) : TaskReservationAccess {
    override fun read(id: String) = taskContext { reservations.execute(id)?.let { TaskReservation(it.roomId, it.expiresAt) } }
}
