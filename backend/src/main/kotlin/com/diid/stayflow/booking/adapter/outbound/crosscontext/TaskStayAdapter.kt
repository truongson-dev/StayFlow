package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.port.outbound.StayEnd
import com.diid.stayflow.booking.application.port.outbound.StayEndReason
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.task.application.command.MoveStayTasksCommand
import com.diid.stayflow.task.application.command.StayTasksWithdrawal
import com.diid.stayflow.task.application.command.WithdrawStayTasksCommand
import com.diid.stayflow.task.application.port.inbound.MoveStayTasksUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawStayTasksUseCase
import com.diid.stayflow.task.application.result.TaskOperationException

class TaskStayAdapter(
    private val move: MoveStayTasksUseCase,
    private val withdraw: WithdrawStayTasksUseCase,
) : ReservationStayTasks {
    override fun move(
        accommodationId: String,
        reservationId: String,
        fromRoomId: String,
        toRoomId: String,
    ) {
        try {
            move.execute(MoveStayTasksCommand(accommodationId, reservationId, fromRoomId, toRoomId))
        } catch (failure: TaskOperationException) {
            throw ReservationFailure("STAY_TASKS_UNAVAILABLE", ReservationFailureKind.UNAVAILABLE, "Could not move the stay's open tasks")
        }
    }

    override fun close(
        accommodationId: String,
        reservationId: String,
        end: StayEnd,
    ): Int =
        try {
            val reason =
                when (end.reason) {
                    StayEndReason.CHECKED_OUT -> StayTasksWithdrawal.STAY_ENDED
                    StayEndReason.CHECK_IN_REVERSED -> StayTasksWithdrawal.CHECK_IN_REVERSED
                }
            withdraw.execute(WithdrawStayTasksCommand(accommodationId, reservationId, reason, end.actorType, end.actorId))
        } catch (failure: TaskOperationException) {
            throw ReservationFailure("STAY_TASKS_UNAVAILABLE", ReservationFailureKind.UNAVAILABLE, "Could not close the stay's open tasks")
        }
}
