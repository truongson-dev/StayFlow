package com.diid.stayflow.finance.application.result

import java.time.Instant
import java.time.LocalDate

/** `shiftId` is null when shifts are off or a non-cash line found no usable open shift. */
data class RecordedCashEntryResult(
    val entryId: String,
    val shiftId: String?,
    val businessDate: LocalDate,
)

data class ReversedCashEntryResult(
    val voidedEntryId: String,
    val reversalEntryId: String,
    val shiftId: String?,
)

data class OpenedPayableResult(
    val debtId: String,
    val code: String,
)

data class OpenedReceivableResult(
    val debtId: String,
    val code: String,
)

/** [remaining] is what the debtor still owes after the credit; 0 once the receivable is void or settled. */
data class CreditedReceivableResult(
    val debtId: String,
    val remaining: Long,
)

/** `debtId` is null when the document had no active payable. */
data class VoidedPayableResult(
    val debtId: String?,
)

/** The lines entered in the hour of the accommodation's clock that starts at [hour]. */
data class CashHourFactResult(
    val hour: Instant,
    val direction: String,
    val group: String,
    val method: String,
    val amount: Long,
    val entryCount: Long,
)

/** Closed shifts dated in the range and the shift open now or at the query's `openAt`. */
data class CashFactsResult(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val closedShifts: List<CashShiftResult>,
    val openShift: CashShiftResult?,
)

/** The cash shift still open: its cash is counted and handed over only when it closes. */
data class OpenCashShiftResult(
    val shiftId: String,
    val businessDate: LocalDate,
    val sequence: Int,
    val openedAt: Instant,
)

/** Unsettled (OPEN / PARTIAL) debts aged at the accommodation's current business date. */
data class DebtFactsResult(
    val accommodationId: String,
    val asOf: LocalDate,
    val debts: List<DebtResult>,
)

data class SupplierPayableResult(
    val supplierId: String,
    val payable: Long,
)

/** The debtor a receivable is owed by, as finance holds it now (an owner may have corrected it). */
data class ReceivablePartyResult(
    val debtId: String,
    val partyName: String,
)

/** A debtor known from the receivables naming it: its latest name and contact, and what it still owes in all. */
data class KnownReceivablePartyResult(
    val name: String,
    val contactName: String?,
    val contactPhone: String?,
    val contactEmail: String?,
    val remaining: Long,
)

/** `refType`/`refId` name the owning document; `requestFingerprint` binds the key to one request body. */
data class IdempotentCashEntryResult(
    val entryId: String,
    val refType: String?,
    val refId: String?,
    val requestFingerprint: String,
)
