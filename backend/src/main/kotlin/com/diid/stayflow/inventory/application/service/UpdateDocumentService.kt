package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.UpdateDocumentCommand
import com.diid.stayflow.inventory.application.port.inbound.UpdateDocumentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.DocumentHeader
import com.diid.stayflow.inventory.domain.model.DocumentType
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository

class UpdateDocumentService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val documents: InventoryDocumentRepository,
    private val drafting: DocumentDrafting,
    private val audit: InventoryAudit,
) : UpdateDocumentUseCase {
    override fun execute(command: UpdateDocumentCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.DOCUMENT_CREATE, write = true)
                val stored = documents.find(scope.id, command.documentId, lock = true) ?: missing("Document not found")
                stored.requireDraft()
                val current = stored.header
                val sent = command.supplierId
                // Only a newly chosen supplier is checked, so a draft keeps a supplier deactivated after it was chosen.
                val supplierId =
                    if (sent == null || sent.value == current.supplierId) current.supplierId else drafting.supplier(scope, sent.value)
                val header =
                    DocumentHeader.of(
                        supplierId,
                        command.documentDate ?: current.documentDate,
                        if (command.payment == null) current.payment else drafting.payment(command.payment.value),
                        command.note.or(current.note),
                    )
                if (command.recounted == true && stored.type != DocumentType.STOCKTAKE) {
                    invalidField("recounted", "Only stocktakes can acknowledge a recount")
                }
                val drafted = command.lines?.let { drafting.lines(scope, stored.store, stored.id, it) }
                val snapshots = stored.lines.associate { it.itemId to it.stocktakeMovementCount }
                val lines =
                    when {
                        command.recounted == true -> drafting.recounted(scope, stored.store, drafted ?: stored.lines)
                        stored.type == DocumentType.STOCKTAKE -> drafted?.map { it.copy(stocktakeMovementCount = snapshots[it.itemId]) }
                        else -> drafted
                    }
                val revised = stored.revise(header, lines ?: stored.lines, scope.now)
                documents.update(revised, replaceLines = lines != null)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.document.updated",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "inventory_document",
                        revised.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = revised.auditSnapshot(),
                        details =
                            mapOf("noteChanged" to (stored.header.note != revised.header.note)),
                    ),
                )
                revised.result()
            }
        }
}
