package com.diid.stayflow.inventory.application.result

enum class InventoryOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

/**
 * Public failure of every inventory use case; [code] is the client contract (e.g. `INVENTORY_STOCK_NEGATIVE`).
 * Failures of billing and finance keep their own codes (`BILLING_FOLIO_CLOSED`, `FINANCE_SHIFT_REQUIRED`, ...),
 * except a settled payable, which is `INVENTORY_DOCUMENT_HAS_SETTLED_DEBT`.
 */
class InventoryOperationException(
    val code: String,
    val kind: InventoryOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
