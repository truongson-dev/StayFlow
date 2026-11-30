package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.invalid
import com.diid.stayflow.billing.domain.exception.invalidField
import java.time.Instant

enum class FolioStatus {
    OPEN,
    CLOSED,
}

/** A settlement account for stays or a pre-arrival booking. Totals are derived from its ledger. */
data class Folio(
    val id: String,
    val accommodationId: String,
    val bookingId: String?,
    val status: FolioStatus,
    val closedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val primaryReservationId: String? = null,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || bookingId?.isBlank() == true) invalid("Invalid folio")
        if (primaryReservationId?.isBlank() == true ||
            (bookingId == null && primaryReservationId == null)
        ) {
            invalid("A folio needs a booking or reservation")
        }
        if ((status == FolioStatus.CLOSED) != (closedAt != null)) invalid("Folio close facts conflict with status")
    }

    fun requireOpen() {
        if (status != FolioStatus.OPEN) conflict("The folio is closed", "BILLING_FOLIO_CLOSED")
    }

    /** Only a settled folio (`balance = 0`) closes, so an overpayment stays refundable; closing again keeps the first close. */
    fun close(
        balance: FolioBalance,
        now: Instant,
    ): Folio {
        if (status == FolioStatus.CLOSED) return this
        if (balance.balance > 0) conflict("The folio still has a balance due", "BILLING_BALANCE_DUE", mapOf("balance" to balance.balance))
        if (balance.balance < 0) conflict("Refund the overpayment before closing the folio", params = mapOf("balance" to balance.balance))
        return copy(status = FolioStatus.CLOSED, closedAt = now, updatedAt = maxOf(now, updatedAt))
    }

    /** A reinstated no-show (B36) charges its stay again, so the folio its no-show closed opens again. */
    fun reopen(now: Instant): Folio =
        if (status == FolioStatus.OPEN) this else copy(status = FolioStatus.OPEN, closedAt = null, updatedAt = maxOf(now, updatedAt))

    companion object {
        fun open(
            id: String,
            accommodationId: String,
            bookingId: String?,
            now: Instant,
            primaryReservationId: String? = null,
        ) = Folio(id, accommodationId, bookingId, FolioStatus.OPEN, null, now, now, primaryReservationId)
    }
}

/**
 * `total = Σ (charge + its VAT)`, `paid = Σ PAYMENT − Σ REFUND`, `balance = total − paid`
 * (> 0 still owed, < 0 overpaid). [onAccount] is the part of `paid` settled through receivables (payments on
 * account less the credits given back on them), so `paid − onAccount` is what actually reached the desk.
 * Always computed from the stored lines.
 */
data class FolioBalance(
    val total: Long,
    val paid: Long,
    val onAccount: Long = 0,
) {
    val balance: Long get() = exactAmount { Math.subtractExact(total, paid) }

    /** What the guest has paid beyond the charges. */
    val overpayment: Long get() = if (balance < 0) exactAmount { Math.negateExact(balance) } else 0L

    /** Net money taken through the desk; a receivable brought none. */
    val received: Long get() = exactAmount { Math.subtractExact(paid, onAccount) }

    /**
     * The ceiling of a refund in money: the overpayment, never more than the desk actually received (net of
     * refunds). An amount settled on account is given back by crediting its receivable instead.
     */
    val refundable: Long get() = minOf(overpayment, maxOf(0L, received))

    fun with(payment: Payment) =
        FolioBalance(
            total,
            exactAmount { Math.addExact(paid, payment.signedAmount) },
            if (payment.onAccount) exactAmount { Math.addExact(onAccount, payment.signedAmount) } else onAccount,
        )

    companion object {
        /** Numeric API money must remain exact in every supported client, including after VAT and aggregation. */
        fun requireSupportedAmounts(
            charges: List<FolioCharge>,
            payments: List<Payment>,
        ) {
            val limit = 9_007_199_254_740_991L

            fun check(amount: Long) {
                if (amount !in -limit..limit) {
                    invalidField("amount", "Amount exceeds the supported exact range")
                }
            }
            charges.forEach { line ->
                check(line.unitAmount)
                check(line.amount)
                check(line.vatAmount)
                check(line.gross)
            }
            payments.forEach { check(it.signedAmount) }
            val totals = of(charges, payments)
            listOf(totals.total, totals.paid, totals.onAccount, totals.balance, totals.received, totals.refundable).forEach(::check)
        }

        fun of(
            charges: List<FolioCharge>,
            payments: List<Payment>,
        ) = FolioBalance(
            exactAmount { charges.fold(0L) { sum, charge -> Math.addExact(sum, charge.gross) } },
            sum(payments),
            sum(payments.filter { it.onAccount }),
        )

        private fun sum(payments: List<Payment>) =
            exactAmount { payments.fold(0L) { sum, payment -> Math.addExact(sum, payment.signedAmount) } }
    }
}
