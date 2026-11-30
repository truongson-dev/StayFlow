package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.DocumentLineCommand
import com.diid.stayflow.inventory.application.command.DocumentPaymentCommand
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.DocumentLine
import com.diid.stayflow.inventory.domain.model.DocumentLineInput
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.InventoryLimits
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.PaymentMode
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import java.util.UUID

/**
 * Builds draft lines from the accommodation's own items of the document's store (GOODS only in FRONT) and checks the
 * chosen supplier.
 */
class DocumentDrafting(
    private val items: CatalogItemRepository,
    private val internalItems: InternalItemRepository,
    private val directory: SupplierDirectory,
    private val stock: StockKeeper,
) {
    fun lines(
        scope: InventoryScope,
        store: InventoryStore,
        documentId: String,
        commands: List<DocumentLineCommand>,
    ): List<DocumentLine> {
        if (commands.isEmpty()) invalidField("lines", "A document needs at least one line")
        if (commands.size > InventoryLimits.LINES) invalidField("lines", "A document holds at most ${InventoryLimits.LINES} lines")
        val ids = commands.map { it.itemId }.toSet()
        if (ids.any { it.isBlank() }) invalidField("lines.itemId", "itemId is required")
        val found =
            when (store) {
                InventoryStore.FRONT -> items.findAll(scope.id, ids)
                InventoryStore.INTERNAL -> internalItems.findAll(scope.id, ids)
            }.associateBy { it.id }
        ids.firstOrNull { it !in found }?.let { missing(StockKeeper.notFound(store)) }
        found.values.firstOrNull { it is CatalogItem && it.type != ItemType.GOODS }?.let {
            conflict("Only goods move through stock documents", "INVENTORY_ITEM_NOT_GOODS", mapOf("itemId" to it.id))
        }
        return commands.map {
            InventoryDocument.line(
                UUID.randomUUID().toString(),
                scope.id,
                documentId,
                DocumentLineInput(it.itemId, it.qty, it.unitCost),
                scope.now,
            )
        }
    }

    /** Saving a physical recount establishes the baseline while competing stock writers are locked out. */
    fun recounted(
        scope: InventoryScope,
        store: InventoryStore,
        lines: List<DocumentLine>,
    ): List<DocumentLine> =
        stock.change(scope, store, lines.map { it.itemId }) {
            val counts = stock.movementCounts(scope, store, lines.map { it.itemId }.toSet())
            lines.map { it.copy(stocktakeMovementCount = counts.getValue(it.itemId)) }
        }

    /** The payment a request names, or none when the request clears it. */
    fun payment(command: DocumentPaymentCommand?): DocumentPayment? =
        command?.let {
            DocumentPayment.of(
                parseEnum(PaymentMode.entries, it.mode, "payment.mode"),
                it.method?.let { method -> parseEnum(PaymentMethod.entries, method, "payment.method") },
                it.dueDate,
            )
        }

    /** A newly chosen supplier must exist in the accommodation and be active. */
    fun supplier(
        scope: InventoryScope,
        supplierId: String?,
    ): String? {
        val id = supplierId?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val supplier = directory.require(scope.id, id)
        if (!supplier.active) invalidField("supplierId", "Supplier ${supplier.code} is inactive")
        return supplier.id
    }
}
