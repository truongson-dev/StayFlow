package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind
import com.diid.stayflow.inventory.domain.exception.InventoryFailure

/** Domain failures leave the context only as its public [InventoryOperationException]. */
internal fun <T> inventoryOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: InventoryFailure) {
        throw InventoryOperationException(
            failure.code,
            InventoryOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }
