package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind
import com.diid.stayflow.task.application.result.TaskOperationException

/**
 * Provider implementation failures remain outside the caller's public contract. Billing, finance and task business
 * failures keep their own code (`BILLING_FOLIO_CLOSED`, `FINANCE_SHIFT_REQUIRED`, `TASK_READ_ONLY`, ...) as inventory failures.
 */
internal fun <T> inventoryContext(block: () -> T): T =
    try {
        block()
    } catch (failure: InventoryOperationException) {
        throw failure
    } catch (failure: BookingOperationException) {
        throw InventoryOperationException(
            failure.code,
            InventoryOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    } catch (failure: BillingOperationException) {
        throw InventoryOperationException(
            failure.code,
            InventoryOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    } catch (failure: FinanceOperationException) {
        throw InventoryOperationException(
            failure.code,
            InventoryOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    } catch (failure: TaskOperationException) {
        throw InventoryOperationException(
            failure.code,
            InventoryOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    } catch (failure: RuntimeException) {
        throw InventoryOperationException(
            "INVENTORY_UNAVAILABLE",
            InventoryOperationFailureKind.UNAVAILABLE,
            "Required context is unavailable",
        )
    }
