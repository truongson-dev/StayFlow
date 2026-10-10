package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind

/**
 * Provider implementation failures remain outside the caller's public contract. Inventory business failures of a
 * guest order keep their code, e.g. `INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE`, `BILLING_FOLIO_CLOSED`.
 */
internal fun <T> taskContext(block: () -> T): T =
    try {
        block()
    } catch (failure: TaskOperationException) {
        throw failure
    } catch (failure: InventoryOperationException) {
        throw TaskOperationException(
            failure.code,
            TaskOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    } catch (failure: RuntimeException) {
        throw TaskOperationException("TASK_CONTEXT_UNAVAILABLE", TaskOperationFailureKind.UNAVAILABLE, "Required context is unavailable")
    }
