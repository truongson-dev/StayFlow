package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository

/** Display-only facts captured in the same transaction, always scoped to the originating hotel. */
class InventoryAuditItemLabels(
    private val catalog: CatalogItemRepository,
    private val internal: InternalItemRepository,
) {
    fun find(
        accommodationId: String,
        internalStore: Boolean,
        ids: Set<String>,
    ): Map<String, Pair<String, String>> {
        if (ids.isEmpty()) return emptyMap()
        return if (internalStore) {
            internal.findAll(accommodationId, ids).associate { it.id to (it.code to it.details.name) }
        } else {
            catalog.findAll(accommodationId, ids).associate { it.id to (it.code to it.details.name) }
        }
    }
}
