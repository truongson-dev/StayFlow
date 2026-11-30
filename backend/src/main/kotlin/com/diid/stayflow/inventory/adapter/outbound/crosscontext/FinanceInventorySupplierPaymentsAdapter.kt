package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.command.FinanceActorReference
import com.diid.stayflow.finance.application.command.RecordCashEntryCommand
import com.diid.stayflow.finance.application.command.ReverseOwnedCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.ReverseOwnedCashEntryUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventorySupplierPayments
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.PaymentMethod

/** A receipt paid on the spot owns one `OUT / SUPPLIER` cash line (`refType = INVENTORY_DOCUMENT`); voiding the receipt reverses it. */
class FinanceInventorySupplierPaymentsAdapter(
    private val cashEntries: RecordCashEntryUseCase,
    private val reversals: ReverseOwnedCashEntryUseCase,
) : InventorySupplierPayments {
    override fun pay(
        accommodationId: String,
        documentId: String,
        method: PaymentMethod,
        amount: Long,
        note: String,
        actor: InventoryActorRef,
    ) {
        inventoryContext {
            cashEntries.execute(
                RecordCashEntryCommand(
                    accommodationId,
                    "OUT",
                    "SUPPLIER",
                    amount,
                    method.name,
                    INVENTORY_DOCUMENT_REF,
                    documentId,
                    note,
                    FinanceActorReference(actor.type, actor.id),
                ),
            )
        }
    }

    override fun reverse(
        accommodationId: String,
        documentId: String,
        reason: String,
        actor: InventoryActorRef,
    ) {
        inventoryContext {
            reversals.execute(
                ReverseOwnedCashEntryCommand(
                    accommodationId,
                    INVENTORY_DOCUMENT_REF,
                    documentId,
                    reason,
                    FinanceActorReference(actor.type, actor.id),
                ),
            )
        }
    }

    private companion object {
        const val INVENTORY_DOCUMENT_REF = "INVENTORY_DOCUMENT"
    }
}
