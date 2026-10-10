package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.PostDocumentCommand
import com.diid.stayflow.inventory.application.port.inbound.PostDocumentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayables
import com.diid.stayflow.inventory.application.port.outbound.InventorySupplierPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.DocumentType
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository
import com.diid.stayflow.inventory.domain.service.StockBook

class PostDocumentService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val documents: InventoryDocumentRepository,
    private val stock: StockKeeper,
    private val directory: SupplierDirectory,
    private val payables: InventoryPayables,
    private val supplierPayments: InventorySupplierPayments,
    private val audit: InventoryAudit,
) : PostDocumentUseCase {
    override fun execute(command: PostDocumentCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.DOCUMENT_POST, write = true)
                val document = documents.find(scope.id, command.documentId, lock = true) ?: missing("Document not found")
                document.requirePostable()
                stock.change(scope, document.store, document.lines.map { it.itemId }) { book ->
                    if (document.type == DocumentType.STOCKTAKE) {
                        val counts = stock.movementCounts(scope, document.store, document.lines.map { it.itemId }.toSet())
                        val stale =
                            document.lines.filter {
                                it.stocktakeMovementCount == null || it.stocktakeMovementCount != counts[it.itemId]
                            }
                        if (stale.isNotEmpty()) {
                            conflict(
                                "Stock changed since counting. Recount the items before posting.",
                                "INVENTORY_STOCKTAKE_STALE",
                                mapOf("itemId" to stale.first().itemId, "affectedItemCount" to stale.size),
                            )
                        }
                    }
                    for ((line, delta) in document.changes(book::stock)) {
                        book.apply(
                            line.itemId,
                            delta,
                            MovementSource.DOCUMENT,
                            document.id,
                            StockBook.NEGATIVE,
                            line.unitCost,
                            document.code,
                        )
                    }
                }
                val posted = document.post(scope.author(), scope.now)
                documents.update(posted)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.document.posted",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "inventory_document",
                        posted.id,
                        scope.now,
                        before = document.auditSnapshot(),
                        after = posted.auditSnapshot(),
                    ),
                )
                when (val payment = posted.header.payment) {
                    is DocumentPayment.Paid -> {
                        supplierPayments.pay(scope.id, posted.id, payment.method, posted.total, posted.code, scope.author())
                    }

                    is DocumentPayment.Later -> {
                        val supplier = directory.require(scope.id, requireNotNull(posted.header.supplierId))
                        payables.open(
                            scope.id,
                            supplier.id,
                            posted.id,
                            posted.total,
                            supplier.details.name,
                            payment.dueDate,
                            posted.code,
                            scope.author(),
                        )
                    }

                    null -> {
                        Unit
                    }
                }
                posted.result()
            }
        }
}
