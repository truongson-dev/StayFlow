package com.diid.stayflow.inventory.domain.model

/** `q` matches code, name or phone case-insensitively. */
data class SupplierFilter(
    val q: String?,
    val active: Boolean?,
)

/** [low] keeps GOODS at or below their threshold. */
data class ItemFilter(
    val q: String?,
    val type: ItemType?,
    val group: ItemGroup?,
    val low: Boolean?,
    val active: Boolean? = null,
)

/** [low] keeps internal items at or below their threshold. */
data class InternalItemFilter(
    val q: String?,
    val group: InternalItemGroup?,
    val low: Boolean?,
)

data class DocumentFilter(
    val type: DocumentType?,
    val store: InventoryStore?,
    val status: DocumentStatus?,
)

/** [documentId] keeps the movements a document posted and those its void reversed. */
data class MovementFilter(
    val store: InventoryStore?,
    val itemId: String?,
    val documentId: String?,
)

/** [reservationId] keeps the orders a guest placed from that stay. */
data class OrderFilter(
    val status: OrderStatus?,
    val bookingId: String?,
    val reservationId: String? = null,
)
