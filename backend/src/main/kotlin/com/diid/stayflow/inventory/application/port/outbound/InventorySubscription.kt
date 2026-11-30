package com.diid.stayflow.inventory.application.port.outbound

/** Requires an assigned plan for guest-facing hotel operations; does not grant staff permissions. */
interface InventorySubscription {
    fun requireAssigned(accommodationId: String)

    fun requireFeature(
        accommodationId: String,
        permission: String,
    )
}
