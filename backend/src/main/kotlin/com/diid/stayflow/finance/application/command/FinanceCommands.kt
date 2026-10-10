package com.diid.stayflow.finance.application.command

import java.time.LocalDate

/** Authenticated caller of the finance HTTP API. */
data class FinanceActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

/** Who triggered a system write in another context (payment taker, storekeeper); stored as the line's author. */
data class FinanceActorReference(
    val type: String,
    val id: String,
)

/** A PATCH field that was sent; `value = null` clears it. */
data class FieldUpdate<T>(
    val value: T,
)

data class OpenCashShiftCommand(
    val accommodationId: String,
    val openingCash: Long,
    val note: String?,
)

data class CloseCashShiftCommand(
    val accommodationId: String,
    val shiftId: String,
    val closeMethod: String,
    val countedDenominations: Map<String, Int>?,
    val handoverNote: String?,
)

data class CreateCashEntryCommand(
    val accommodationId: String,
    val idempotencyKey: String,
    val direction: String,
    val group: String,
    val amount: Long,
    val method: String,
    val note: String?,
    val taskId: String?,
)

data class VoidCashEntryCommand(
    val accommodationId: String,
    val entryId: String,
    val reason: String?,
)

data class CreateDebtCommand(
    val accommodationId: String,
    val kind: String,
    val partyName: String?,
    val supplierId: String?,
    val total: Long,
    val dueDate: LocalDate?,
    val note: String?,
    val idempotencyKey: String? = null,
    val contactName: String? = null,
    val contactPhone: String? = null,
    val contactEmail: String? = null,
)

data class UpdateDebtCommand(
    val accommodationId: String,
    val debtId: String,
    val version: Long,
    val partyName: String? = null,
    val total: Long? = null,
    val dueDate: FieldUpdate<LocalDate?>? = null,
    val note: FieldUpdate<String?>? = null,
    val contactName: FieldUpdate<String?>? = null,
    val contactPhone: FieldUpdate<String?>? = null,
    val contactEmail: FieldUpdate<String?>? = null,
)

data class VoidDebtCommand(
    val accommodationId: String,
    val debtId: String,
    val version: Long?,
)

data class SettleDebtCommand(
    val accommodationId: String,
    val debtId: String,
    val idempotencyKey: String,
    val amount: Long,
    val method: String,
    val reference: String?,
    val note: String?,
)

/**
 * A cash line owned by another workflow: `refType` is `PAYMENT` (billing), `SERVICE_ORDER` (inventory walk-in order) or
 * `INVENTORY_DOCUMENT` (a stock receipt paid on the spot).
 * Runs the shift gate inside the caller's transaction.
 */
data class RecordCashEntryCommand(
    val accommodationId: String,
    val direction: String,
    val group: String,
    val amount: Long,
    val method: String,
    val refType: String,
    val refId: String,
    val note: String? = null,
    val actor: FinanceActorReference? = null,
    /** The owner's client retry key and its request fingerprint, stored on the line; both or neither. */
    val idempotencyKey: String? = null,
    val requestFingerprint: String? = null,
)

/** Voids the line written for an owned document and appends its reversal in the current shift. */
data class ReverseOwnedCashEntryCommand(
    val accommodationId: String,
    val refType: String,
    val refId: String,
    val reason: String,
    val actor: FinanceActorReference,
)

/** Payable opened by a document of another context, e.g. `INVENTORY_DOCUMENT`; one active debt per document. */
data class OpenPayableCommand(
    val accommodationId: String,
    val supplierId: String?,
    val sourceType: String,
    val sourceId: String,
    val total: Long,
    val partyName: String,
    val dueDate: LocalDate? = null,
    val note: String? = null,
    val actor: FinanceActorReference? = null,
)

data class VoidPayableCommand(
    val accommodationId: String,
    val sourceType: String,
    val sourceId: String,
)

/**
 * Receivable opened by a booking's folio payment on account (`FOLIO_PAYMENT` / payment id): an OTA that collected
 * from the guest, or the balance a folio transferred to a debtor. One active debt per source.
 */
data class OpenReceivableCommand(
    val accommodationId: String,
    val bookingId: String?,
    val sourceType: String,
    val sourceId: String,
    val total: Long,
    val partyName: String,
    val note: String? = null,
    val actor: FinanceActorReference? = null,
    val contactName: String? = null,
    val contactPhone: String? = null,
    val contactEmail: String? = null,
    val personalContact: Boolean = false,
)

/** Gives back [amount] of the source's active receivable that has not been settled yet. */
data class CreditReceivableCommand(
    val accommodationId: String,
    val sourceType: String,
    val sourceId: String,
    val amount: Long,
)

/** Explicit payout of previously collected money from one folio-owned receivable. */
data class RefundSettledReceivableCommand(
    val accommodationId: String,
    val sourceId: String,
    val billingPaymentId: String,
    val amount: Long,
    val method: String,
    val reason: String?,
    val actor: FinanceActorReference,
)
