package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CreateCheckoutTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork

class CreateCheckoutTaskService(
    private val work: TaskUnitOfWork,
    private val issuer: RoomTaskIssuer,
) : CreateCheckoutTaskUseCase {
    override fun execute(command: CreateCheckoutTaskCommand) =
        taskOperation {
            work.execute {
                // Internal Booking operation without a requesting viewer; no self-claim capability.
                issuer.checkoutCleaning(command.accommodationId, command.roomId, command.content).result(canClaim = false)
            }
        }
}
