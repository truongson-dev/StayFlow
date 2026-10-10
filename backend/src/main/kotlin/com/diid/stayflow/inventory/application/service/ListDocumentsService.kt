package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListDocumentsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.ListDocumentsQuery
import com.diid.stayflow.inventory.domain.model.DocumentFilter
import com.diid.stayflow.inventory.domain.model.DocumentStatus
import com.diid.stayflow.inventory.domain.model.DocumentType
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository

class ListDocumentsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val documents: InventoryDocumentRepository,
) : ListDocumentsUseCase {
    override fun execute(query: ListDocumentsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.DOCUMENT_READ)
                val filter =
                    DocumentFilter(
                        query.type?.let { parseEnum(DocumentType.entries, it, "type") },
                        query.store?.let { parseEnum(InventoryStore.entries, it, "store") },
                        query.status?.let { parseEnum(DocumentStatus.entries, it, "status") },
                    )
                documents.list(scope.id, filter, InventoryPage(query.page, query.size)).result { it.result() }
            }
        }
}
