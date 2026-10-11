package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeSequences
import com.diid.stayflow.inventory.application.port.outbound.InventoryLocks

/** `<PREFIX><YY>-<NNNN>`: max + 1 within the business year, generated under the accommodation's code lock. */
class InventoryCodes(
    private val locks: InventoryLocks,
    private val sequences: InventoryCodeSequences,
) {
    fun next(
        scope: InventoryScope,
        kind: InventoryCodeKind,
        prefix: String,
    ): String {
        locks.acquire(scope.id, "inventory:code:$prefix")
        val yearPrefix = "%s%02d-".format(prefix, scope.today.year % 100)
        val sequence = (sequences.last(scope.id, kind, yearPrefix) ?: 0) + 1
        return yearPrefix + "%04d".format(sequence)
    }

    companion object {
        const val SUPPLIER = "NCC"
        const val ITEM = "MH"
        const val INTERNAL_ITEM = "VT"
        const val SERVICE_ORDER = "SO"
    }
}
