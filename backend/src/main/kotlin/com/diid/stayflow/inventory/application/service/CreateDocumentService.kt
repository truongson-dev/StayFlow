package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CreateDocumentCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateDocumentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.DocumentHeader
import com.diid.stayflow.inventory.domain.model.DocumentType
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository
import java.util.UUID

class CreateDocumentService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val documents: InventoryDocumentRepository,
    private val drafting: DocumentDrafting,
    private val codes: InventoryCodes,
    private val audit: InventoryAudit,
) : CreateDocumentUseCase {
    override fun execute(command: CreateDocumentCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.DOCUMENT_CREATE, write = true)
                val type = parseEnum(DocumentType.entries, command.type, "type")
                val store = command.store?.let { parseEnum(InventoryStore.entries, it, "store") } ?: InventoryStore.FRONT
                val id = UUID.randomUUID().toString()
                val header =
                    DocumentHeader.of(
                        drafting.supplier(scope, command.supplierId),
                        command.documentDate ?: scope.today,
                        drafting.payment(command.payment),
                        command.note,
                    )
                val drafted = drafting.lines(scope, store, id, command.lines)
                val lines = if (type == DocumentType.STOCKTAKE) drafting.recounted(scope, store, drafted) else drafted
                val code = codes.next(scope, InventoryCodeKind.DOCUMENT, type.codePrefix)
                val document = InventoryDocument.draft(id, scope.id, code, type, store, header, lines, scope.author(), scope.now)
                documents.insert(document)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.document.created",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "inventory_document",
                        document.id,
                        scope.now,
                        before = emptyMap(),
                        after = document.auditSnapshot(),
                    ),
                )
                document.result()
            }
        }
}
