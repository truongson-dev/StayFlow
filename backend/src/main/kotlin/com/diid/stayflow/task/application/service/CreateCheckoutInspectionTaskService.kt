package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CreateCheckoutInspectionTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskReservationAccess
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.result.CheckoutInspectionTaskResult
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

/**
 * Booking's pre-checkout room inspection; a cancelled inspection is replaced, any other one is returned again. A new
 * inspection reports into the room's checkout process case when booking names one (BPMN-04), and goes straight to
 * reception when no housekeeping is on duty to offer it to.
 */
class CreateCheckoutInspectionTaskService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val reservations: TaskReservationAccess,
    private val issuer: RoomTaskIssuer,
) : CreateCheckoutInspectionTaskUseCase {
    override fun execute(command: CreateCheckoutInspectionTaskCommand) =
        taskOperation {
            work.execute {
                val reservationId = command.reservationId
                if (reservationId != null) {
                    if (reservations.read(reservationId)?.roomId != command.roomId) forbidden()
                    tasks.lockOrigin(command.accommodationId, reservationId, ORIGIN)
                    tasks.latestForOrigin(command.accommodationId, reservationId, ORIGIN)?.let {
                        return@execute CheckoutInspectionTaskResult(it.id)
                    }
                }
                val link = TaskProcessLink.checkout(command.caseId)
                CheckoutInspectionTaskResult(
                    issuer.checkoutInspection(command.accommodationId, command.roomId, reservationId, command.content, ORIGIN, link).id,
                )
            }
        }

    internal companion object {
        const val ORIGIN = com.diid.stayflow.task.domain.model.Task.CHECKOUT_INSPECTION_ORIGIN
    }
}
