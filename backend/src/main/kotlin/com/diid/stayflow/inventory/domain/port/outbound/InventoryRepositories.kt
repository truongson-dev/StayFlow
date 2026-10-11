package com.diid.stayflow.inventory.domain.port.outbound

import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.DocumentFilter
import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InternalItemFilter
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.ItemFilter
import com.diid.stayflow.inventory.domain.model.MovementFilter
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.model.OrderFilter
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.StockMovement
import com.diid.stayflow.inventory.domain.model.Supplier
import com.diid.stayflow.inventory.domain.model.SupplierFilter
// Every read and write is filtered by accommodation.

interface SupplierRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): Supplier?

    fun list(
        accommodationId: String,
        filter: SupplierFilter,
        page: InventoryPage,
    ): InventorySlice<Supplier>

    fun insert(supplier: Supplier)

    fun update(supplier: Supplier)
}

interface CatalogItemRepository {
    fun find(
        accommodationId: String,
        id: String,
    ): CatalogItem?

    /**
     * Items among [ids] that exist in the accommodation. [lock] takes `FOR UPDATE` in id order, so two writers
     * touching the same items never deadlock and stock is read after the other writer committed.
     */
    fun findAll(
        accommodationId: String,
        ids: Collection<String>,
        lock: Boolean = false,
    ): List<CatalogItem>

    fun list(
        accommodationId: String,
        filter: ItemFilter,
        page: InventoryPage,
    ): InventorySlice<CatalogItem>

    fun insert(item: CatalogItem)

    /** Sale fields and activity; stock is left to [updateStock]. */
    fun update(item: CatalogItem)

    fun updateStock(item: CatalogItem)
}

/** The INTERNAL store's items; locking follows [CatalogItemRepository.findAll]. */
interface InternalItemRepository {
    fun find(
        accommodationId: String,
        id: String,
    ): InternalItem?

    fun findAll(
        accommodationId: String,
        ids: Collection<String>,
        lock: Boolean = false,
    ): List<InternalItem>

    fun list(
        accommodationId: String,
        filter: InternalItemFilter,
        page: InventoryPage,
    ): InventorySlice<InternalItem>

    fun insert(item: InternalItem)

    /** Name, group, unit, threshold and activity; stock is left to [updateStock]. */
    fun update(item: InternalItem)

    fun updateStock(item: InternalItem)
}

interface InventoryDocumentRepository {
    /** [lock] takes `FOR UPDATE` on the document row. */
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): InventoryDocument?

    fun list(
        accommodationId: String,
        filter: DocumentFilter,
        page: InventoryPage,
    ): InventorySlice<InventoryDocument>

    fun insert(document: InventoryDocument)

    /** Header, status and stamps; [replaceLines] rewrites the lines of a draft. */
    fun update(
        document: InventoryDocument,
        replaceLines: Boolean = false,
    )
}

/** The append-only ledger. */
interface StockMovementRepository {
    /** Called while holding the same item locks as stock writers; ledger rows are immutable. */
    fun counts(
        accommodationId: String,
        store: InventoryStore,
        itemIds: Set<String>,
    ): Map<String, Long>

    fun insertAll(movements: List<StockMovement>)

    fun bySource(
        accommodationId: String,
        source: MovementSource,
        sourceId: String,
    ): List<StockMovement>

    fun list(
        accommodationId: String,
        filter: MovementFilter,
        page: InventoryPage,
    ): InventorySlice<StockMovement>
}

interface ServiceOrderRepository {
    /** [lock] takes `FOR UPDATE` on the order row. */
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): ServiceOrder?

    /** The guest order that task [taskId] delivers; [lock] takes `FOR UPDATE` on the order row. */
    fun findByTask(
        accommodationId: String,
        taskId: String,
        lock: Boolean = false,
    ): ServiceOrder?

    fun list(
        accommodationId: String,
        filter: OrderFilter,
        page: InventoryPage,
    ): InventorySlice<ServiceOrder>

    /** Served guest orders whose collected cash reception has not received, oldest first; optional booking and stay filters intersect. */
    fun pendingCash(
        accommodationId: String,
        bookingId: String? = null,
        reservationId: String? = null,
    ): List<ServiceOrder>

    /** Orders of booking [bookingId] not yet served nor cancelled (they charge its folio when served), oldest first. */
    fun openForBooking(
        accommodationId: String,
        bookingId: String?,
    ): List<ServiceOrder>

    fun insert(order: ServiceOrder)

    /** Writes the order row only when its stored version is [expectedVersion]; false when another writer won. */
    fun update(
        order: ServiceOrder,
        expectedVersion: Long,
        replaceItems: Boolean = false,
    ): Boolean
}
