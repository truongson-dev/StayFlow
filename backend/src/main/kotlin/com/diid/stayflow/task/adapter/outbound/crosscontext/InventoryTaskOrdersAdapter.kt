package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.command.GuestOrderTaskCommand
import com.diid.stayflow.inventory.application.port.inbound.CancelGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.DeliverGuestOrderUseCase
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.domain.model.Task

/** Inventory owns guest orders; a task without one is left alone there. */
class InventoryTaskOrdersAdapter(
    private val deliver: DeliverGuestOrderUseCase,
    private val cancel: CancelGuestOrderUseCase,
) : TaskOrders {
    override fun delivered(
        task: Task,
        staffId: String,
        cashCollected: Boolean?,
    ) = taskContext { deliver.execute(GuestOrderTaskCommand(task.accommodationId, task.id, STAFF, staffId, cashCollected)) }

    override fun cancelled(task: Task) =
        taskContext { cancel.execute(GuestOrderTaskCommand(task.accommodationId, task.id, GUEST, task.reservationId ?: task.id)) }

    override fun withdrawn(
        task: Task,
        staffId: String,
        reason: String,
    ) = taskContext { cancel.execute(GuestOrderTaskCommand(task.accommodationId, task.id, STAFF, staffId, reason = reason)) }

    private companion object {
        const val STAFF = "STAFF"
        const val GUEST = "GUEST"
    }
}
