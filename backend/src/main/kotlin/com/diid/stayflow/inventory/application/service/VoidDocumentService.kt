package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.VoidDocumentCommand
import com.diid.stayflow.inventory.application.port.inbound.VoidDocumentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayables
import com.diid.stayflow.inventory.application.port.outbound.InventorySupplierPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.DocumentStatus
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository
import com.diid.stayflow.inventory.domain.port.outbound.StockMovementRepository
import com.diid.stayflow.inventory.domain.service.StockBook

/**
 * A posted document is reversed movement by movement, increases first; its payable is voided first, so a settled one
 * blocks the void (D7). A receipt paid on the spot reverses its cash book line instead, under the cash shift rules.
 */
class VoidDocumentService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val documents: InventoryDocumentRepository,
    private val movements: StockMovementRepository,
    private val stock: StockKeeper,
    private val payables: InventoryPayables,
    private val supplierPayments: InventorySupplierPayments,
    private val audit: InventoryAudit,
) : VoidDocumentUseCase {
    override fun execute(command: VoidDocumentCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.DOCUMENT_VOID, write = true)
                val reason = InventoryDocument.voidReason(command.reason)
                val document = documents.find(scope.id, command.documentId, lock = true) ?: missing("Document not found")
                val voided = document.void(reason, scope.author(), scope.now)
                if (document.status == DocumentStatus.POSTED) {
                    when (document.header.payment) {
                        is DocumentPayment.Paid -> supplierPayments.reverse(scope.id, document.id, reason, scope.author())
                        is DocumentPayment.Later -> payables.void(scope.id, document.id)
                        null -> Unit
                    }
                    val posted = movements.bySource(scope.id, MovementSource.DOCUMENT, document.id)
                    stock.change(scope, document.store, posted.map { it.itemId }) { book ->
                        for (movement in document.reversal(posted)) {
                            book.apply(
                                movement.itemId,
                                -movement.qtyDelta,
                                MovementSource.DOCUMENT_VOID,
                                document.id,
                                StockBook.NEGATIVE_ON_VOID,
                                movement.unitCost,
                                document.code,
                            )
                        }
                    }
                }
                documents.update(voided)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.document.voided",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "inventory_document",
                        voided.id,
                        scope.now,
                        before = document.auditSnapshot(),
                        after = voided.auditSnapshot(),
                        reason = reason,
                    ),
                )
                voided.result()
            }
        }
}
