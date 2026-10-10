package com.diid.stayflow.billing.application.port.outbound

import com.diid.stayflow.billing.application.command.BillingActor
import com.diid.stayflow.billing.domain.model.BillingAccommodation
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.CashPurpose
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.model.ReceivableContact

/** Joins the caller's transaction, so system ports write atomically with booking or inventory. */
interface BillingUnitOfWork {
    fun <T> execute(block: () -> T): T
}

fun interface BillingIdentity {
    fun current(): BillingActor
}

interface BillingAuthorization {
    /** Permission and accommodation scope; throws BILLING_UNAUTHENTICATED/FORBIDDEN/NOT_FOUND. */
    fun require(
        actor: BillingActor,
        accommodationId: String,
        permission: String,
    )

    /** The same decision as [require] for a part of an answer: a denial omits that part instead of failing the call. */
    fun allows(
        actor: BillingActor,
        accommodationId: String,
        permission: String,
    ): Boolean
}

fun interface BillingAccommodations {
    fun read(accommodationId: String): BillingAccommodation
}

/** The accommodation's `tax.vat` percent while VAT is on, 0 while it is off. */
fun interface BillingVatRates {
    fun percent(accommodationId: String): Int
}

fun interface BillingBookings {
    /** Null when the booking does not exist in the accommodation. */
    fun find(
        accommodationId: String,
        bookingId: String,
    ): BillingAccount?
}

/** The cash book line a payment or refund owns; finance runs its shift gate inside the current transaction. */
data class PaymentCashLine(
    val accommodationId: String,
    val paymentId: String,
    val purpose: CashPurpose,
    val method: PaymentMethod,
    val amount: Long,
    val note: String?,
    val actor: BillingActorRef,
)

data class RecordedCashLine(
    val entryId: String,
    val shiftId: String?,
)

fun interface BillingCashBook {
    /** Shift-gate failures surface with finance's own codes (`FINANCE_SHIFT_REQUIRED`, `FINANCE_SHIFT_OVERDUE`). */
    fun record(line: PaymentCashLine): RecordedCashLine
}

/** The receivable a payment on account opens: [debtor] owes [amount] for the booking until finance settles it. */
data class PaymentReceivable(
    val accommodationId: String,
    val bookingId: String?,
    val paymentId: String,
    val amount: Long,
    val debtor: String,
    val note: String?,
    val actor: BillingActorRef,
    val contact: ReceivableContact? = null,
)

/**
 * Finance receivables owned by folio payments on account; written in the caller's transaction without touching
 * the cash book or its shift. Finance failures keep their own code.
 */
data class ReceivableRefundSource(
    val debtId: String,
    val partyName: String,
    val remaining: Long,
    val settled: Long,
)

data class SettledReceivablePayout(
    val accommodationId: String,
    val sourcePaymentId: String,
    val refundPaymentId: String,
    val amount: Long,
    val method: String,
    val reason: String?,
    val actor: BillingActorRef,
)

data class ReceivablePayoutResult(
    val debtId: String,
    val cashEntryId: String,
    val cashShiftId: String?,
)

/** A debtor finance already knows; [remaining] is what it still owes across its receivables. */
data class KnownReceivableParty(
    val name: String,
    val contact: ReceivableContact?,
    val remaining: Long,
)

interface BillingReceivables {
    fun balances(
        accommodationId: String,
        paymentIds: Set<String>,
        lock: Boolean,
        debtIds: Map<String, String> = emptyMap(),
    ): Map<String, ReceivableRefundSource>

    fun refund(payout: SettledReceivablePayout): ReceivablePayoutResult

    /** Locks each source debt until the enclosing financial transaction finishes. */
    fun remaining(
        accommodationId: String,
        paymentIds: Set<String>,
    ): Map<String, Long>

    /** Returns the new debt's id. */
    fun open(receivable: PaymentReceivable): String

    /** The debtors whose name contains [search] ignoring accents and case; blank lists the latest ones. */
    fun parties(
        accommodationId: String,
        search: String?,
        size: Int,
    ): List<KnownReceivableParty>

    /** Gives back [amount] of the receivable that payment [paymentId] opened; only its unsettled part can be. */
    fun credit(
        accommodationId: String,
        paymentId: String,
        amount: Long,
    )
}

/** Transaction-scoped mutual exclusion per accommodation and key (idempotency keys). */
fun interface BillingLocks {
    fun acquire(
        accommodationId: String,
        key: String,
    )
}
