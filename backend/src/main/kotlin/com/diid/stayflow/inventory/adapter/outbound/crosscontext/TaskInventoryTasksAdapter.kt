package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.port.outbound.InventoryProcessCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryTasks
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.task.application.command.CreateTaskCommand
import com.diid.stayflow.task.application.command.WithdrawTaskCommand
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawTaskUseCase

/** A guest order is delivered by a `serving` task the guest opens, as any guest request. */
class TaskInventoryTasksAdapter(
    private val create: CreateTaskUseCase,
    private val withdraw: WithdrawTaskUseCase,
) : InventoryTasks {
    override fun request(
        accommodationId: String,
        content: String,
        case: InventoryProcessCase,
    ): String =
        inventoryContext {
            create
                .execute(
                    CreateTaskCommand(
                        accommodationId,
                        SERVING,
                        content,
                        caseId = case.caseId,
                    ),
                ).id
        }

    override fun withdraw(
        accommodationId: String,
        taskId: String,
        actor: InventoryActorRef,
    ) {
        inventoryContext { withdraw.execute(WithdrawTaskCommand(accommodationId, taskId, actor.type, actor.id)) }
    }

    private companion object {
        const val SERVING = "serving"
    }
}
