package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.command.FinanceActorReference
import com.diid.stayflow.finance.application.command.OpenPayableCommand
import com.diid.stayflow.finance.application.command.VoidPayableCommand
import com.diid.stayflow.finance.application.port.inbound.OpenPayableUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidPayableUseCase
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayables
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import java.time.LocalDate

/** The AP debt of a posted receipt (`sourceType = INVENTORY_DOCUMENT`); voiding it after any settlement is refused (D7). */
class FinanceInventoryPayablesAdapter(
    private val payables: OpenPayableUseCase,
    private val voids: VoidPayableUseCase,
) : InventoryPayables {
    override fun open(
        accommodationId: String,
        supplierId: String,
        documentId: String,
        total: Long,
        partyName: String,
        dueDate: LocalDate?,
        note: String,
        actor: InventoryActorRef,
    ) {
        inventoryContext {
            payables.execute(
                OpenPayableCommand(
                    accommodationId,
                    supplierId,
                    InventoryDocument.PAYABLE_SOURCE,
                    documentId,
                    total,
                    partyName,
                    dueDate,
                    note,
                    FinanceActorReference(actor.type, actor.id),
                ),
            )
        }
    }

    override fun void(
        accommodationId: String,
        documentId: String,
    ) {
        inventoryContext {
            try {
                voids.execute(VoidPayableCommand(accommodationId, InventoryDocument.PAYABLE_SOURCE, documentId))
            } catch (failure: FinanceOperationException) {
                if (failure.code != "FINANCE_DEBT_HAS_SETTLEMENT") throw failure
                throw InventoryOperationException(
                    "INVENTORY_DOCUMENT_HAS_SETTLED_DEBT",
                    InventoryOperationFailureKind.CONFLICT,
                    "The receipt's payable is already partly settled",
                    mapOf("documentId" to documentId),
                )
            }
        }
    }
}
