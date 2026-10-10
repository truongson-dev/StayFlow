package com.diid.stayflow.inventory.domain.model

/**
 * Closing stock of one GOODS item at the exclusive period end, reconstructed from current stock and later ledger deltas.
 * [received] / [issued] count documents still valid at that cutoff (D11); void reversals are not period document totals.
 * [consumed] is the net service-order movement in the period. Metadata and activity are current, not historical snapshots.
 * [lastUnitCost] is the latest receipt cost valid at that cutoff, null without a known receipt; not weighted cost or COGS.
 */
data class StockFact(
    val itemId: String,
    val code: String,
    val name: String,
    val unit: String,
    val group: ItemGroup,
    val active: Boolean,
    val stock: Int,
    val lowThreshold: Int,
    val received: Long,
    val issued: Long,
    val consumed: Long,
    val lastUnitCost: Long?,
)

/** Signed service-sale journal quantity/revenue posted in the period; edits and cancellations affect their own day. */
data class ServiceSaleFact(
    val itemId: String,
    val code: String,
    val name: String,
    val type: ItemType,
    val group: ItemGroup,
    val qty: Long,
    val revenue: Long,
    val orders: Long,
    val vat: Long = 0,
)
