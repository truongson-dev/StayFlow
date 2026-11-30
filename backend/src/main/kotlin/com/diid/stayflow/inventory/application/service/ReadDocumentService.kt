package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadDocumentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository

class ReadDocumentService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val documents: InventoryDocumentRepository,
) : ReadDocumentUseCase {
    override fun execute(query: InventoryRecordQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.DOCUMENT_READ)
                (documents.find(scope.id, query.id) ?: missing("Document not found")).result()
            }
        }
}
