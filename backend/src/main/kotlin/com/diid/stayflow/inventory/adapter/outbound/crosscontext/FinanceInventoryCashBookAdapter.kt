package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.command.FinanceActorReference
import com.diid.stayflow.finance.application.command.RecordCashEntryCommand
import com.diid.stayflow.finance.application.command.ReverseOwnedCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.ReadCashEntryByIdempotencyKeyUseCase
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.ReverseOwnedCashEntryUseCase
import com.diid.stayflow.finance.application.query.CashEntryByIdempotencyKeyQuery
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.inventory.application.port.outbound.InventoryCashBook
import com.diid.stayflow.inventory.application.port.outbound.KeyedCashEntry
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryIdempotency
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import java.sql.SQLException

/**
 * A served walk-in order owns one `IN / SERVICE` cash line (`refType = SERVICE_ORDER`); cancelling reverses it (D8).
 * The client's retry key is stored on that line.
 */
class FinanceInventoryCashBookAdapter(
    private val cashEntries: RecordCashEntryUseCase,
    private val reversals: ReverseOwnedCashEntryUseCase,
    private val keyedEntries: ReadCashEntryByIdempotencyKeyUseCase,
) : InventoryCashBook {
    override fun receive(
        accommodationId: String,
        orderId: String,
        method: PaymentMethod,
        amount: Long,
        note: String,
        actor: InventoryActorRef,
        idempotency: InventoryIdempotency?,
    ): String =
        inventoryContext {
            try {
                cashEntries
                    .execute(
                        RecordCashEntryCommand(
                            accommodationId,
                            "IN",
                            "SERVICE",
                            amount,
                            method.name,
                            SERVICE_ORDER_REF,
                            orderId,
                            note,
                            FinanceActorReference(actor.type, actor.id),
                            idempotency?.key,
                            idempotency?.fingerprint,
                        ),
                    ).entryId
            } catch (failure: FinanceOperationException) {
                throw failure
            } catch (failure: RuntimeException) {
                // Another writer stored the key first (unique `cash_entries_idempotency`): the transaction rolls back.
                if (idempotency == null || !failure.uniqueViolation()) throw failure
                throw InventoryOperationException(
                    "INVENTORY_IDEMPOTENCY_CONFLICT",
                    InventoryOperationFailureKind.CONFLICT,
                    "Idempotency-Key was already used for a different request",
                )
            }
        }

    override fun findByKey(
        accommodationId: String,
        key: String,
    ): KeyedCashEntry? =
        inventoryContext {
            keyedEntries.execute(CashEntryByIdempotencyKeyQuery(accommodationId, key))?.let {
                KeyedCashEntry(it.refId.takeIf { _ -> it.refType == SERVICE_ORDER_REF }, it.requestFingerprint)
            }
        }

    override fun reverse(
        accommodationId: String,
        orderId: String,
        reason: String,
        actor: InventoryActorRef,
    ) {
        inventoryContext {
            reversals.execute(
                ReverseOwnedCashEntryCommand(
                    accommodationId,
                    SERVICE_ORDER_REF,
                    orderId,
                    reason,
                    FinanceActorReference(actor.type, actor.id),
                ),
            )
        }
    }

    private fun Throwable.uniqueViolation(): Boolean =
        generateSequence(this) { it.cause }.take(MAX_CAUSES).any { it is SQLException && it.sqlState == UNIQUE_VIOLATION }

    private companion object {
        const val SERVICE_ORDER_REF = "SERVICE_ORDER"
        const val UNIQUE_VIOLATION = "23505"
        const val MAX_CAUSES = 10
    }
}
