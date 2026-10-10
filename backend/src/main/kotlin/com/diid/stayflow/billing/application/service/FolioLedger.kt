package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.result.FolioBalanceResult
import com.diid.stayflow.billing.application.result.FolioResult
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioBalance
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioFunds
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.MovedMoney
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.exactAmount
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.FolioTransferRepository
import com.diid.stayflow.billing.domain.port.outbound.PaymentRepository

/** A folio with every line it holds; the balance is derived here and never stored. */
class FolioState(
    val folio: Folio,
    val charges: List<FolioCharge>,
    val payments: List<Payment>,
    val moved: List<MovedMoney> = emptyList(),
) {
    /** The money of this folio: its [payments] with [moved] money taken out and added. */
    val funds = FolioFunds.of(folio.id, payments, moved)

    val balance = FolioBalance.of(charges, funds)

    /** The VAT inside `balance.total`. */
    val vat = exactAmount { charges.fold(0L) { sum, charge -> Math.addExact(sum, charge.vatAmount) } }

    /** What this folio received from a collected [source] and has not refunded: a payment split over folios is held per folio. */
    fun heldFrom(source: Payment): Long =
        exactAmount {
            funds
                .filter { it.kind == PaymentKind.REFUND && it.sourcePaymentId == source.id }
                .fold(source.amount) { held, refund -> Math.subtractExact(held, refund.amount) }
        }

    fun with(
        folio: Folio = this.folio,
        charges: List<FolioCharge> = this.charges,
        payments: List<Payment> = this.payments,
    ) = FolioState(folio, charges, payments, moved)
}

/** Loads folios by booking, always within one accommodation. */
class FolioLedger(
    private val folios: FolioRepository,
    private val payments: PaymentRepository,
    private val transfers: FolioTransferRepository,
) {
    /** The booking's folios, oldest first. */
    fun folios(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ): List<Folio> = if (bookingId.isBlank()) emptyList() else folios.forBooking(accommodationId, bookingId, lock)

    /** Every folio of a booking that has one; a booking without a folio is missing. */
    fun states(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ): List<FolioState> = folios(accommodationId, bookingId, lock).map(::state).ifEmpty { missing("Folio not found") }

    /** [state] for many folios at once, for list screens. */
    fun statesOf(
        accommodationId: String,
        all: List<Folio>,
    ): List<FolioState> {
        val ids = all.map { it.id }.toSet()
        val charges = folios.chargesForFolios(accommodationId, ids).groupBy { it.folioId }
        val receipts = payments.forFolios(accommodationId, ids).groupBy { it.folioId }
        val moves = transfers.forFolios(accommodationId, ids)
        val sources = payments.byIds(accommodationId, moves.map { it.paymentId }.toSet()).associateBy { it.id }
        return all.map { folio ->
            FolioState(
                folio,
                charges[folio.id].orEmpty(),
                receipts[folio.id].orEmpty(),
                moves.filter { it.fromFolioId == folio.id || it.toFolioId == folio.id }.map {
                    MovedMoney(
                        it,
                        sources.getValue(it.paymentId),
                    )
                },
            )
        }
    }

    /** The one folio a booking-level request can mean; a group paying on several folios has to name one. */
    fun require(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ): Folio {
        val all = folios(accommodationId, bookingId, lock)
        if (all.size > 1) conflict("This booking pays on several accounts; choose one", "BILLING_FOLIO_REQUIRED")
        return all.singleOrNull() ?: missing("Folio not found")
    }

    fun state(folio: Folio): FolioState {
        val moved = transfers.forFolios(folio.accommodationId, setOf(folio.id))
        val sources = payments.byIds(folio.accommodationId, moved.map { it.paymentId }.toSet()).associateBy { it.id }
        return FolioState(
            folio,
            folios.charges(folio.accommodationId, folio.id),
            payments.list(folio.accommodationId, folio.id),
            moved.map { MovedMoney(it, sources.getValue(it.paymentId)) },
        )
    }

    fun byId(
        accommodationId: String,
        folioId: String,
        lock: Boolean = false,
    ): FolioState =
        state(
            (if (lock) folios.lockById(accommodationId, folioId) else folios.findById(accommodationId, folioId))
                ?: missing("Folio not found"),
        )

    fun load(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ) = state(require(accommodationId, bookingId, lock))
}

/**
 * A booking's money in one figure, for a booking-level screen. Accounts never net: what is owed on one account says
 * nothing about what is overpaid on another, so the balance is what is still due and, once nothing is, what is overpaid.
 * The result names the account to settle next.
 */
internal fun List<FolioState>.bookingBalance(): FolioBalanceResult {
    if (size == 1) return single().balanceResult()
    val next = firstOrNull { it.balance.balance > 0 } ?: firstOrNull { it.balance.balance < 0 } ?: first()
    val due = exactAmount { fold(0L) { sum, state -> Math.addExact(sum, maxOf(0L, state.balance.balance)) } }
    val over = exactAmount { fold(0L) { sum, state -> Math.addExact(sum, minOf(0L, state.balance.balance)) } }
    val total = exactAmount { fold(0L) { sum, state -> Math.addExact(sum, state.balance.total) } }
    val vat = exactAmount { fold(0L) { sum, state -> Math.addExact(sum, state.vat) } }
    return FolioBalanceResult(
        next.folio.id,
        next.folio.bookingId,
        (firstOrNull { it.folio.status == FolioStatus.OPEN } ?: first()).folio.status.name,
        total - vat,
        vat,
        total,
        exactAmount { fold(0L) { sum, state -> Math.addExact(sum, state.balance.paid) } },
        if (due > 0) due else over,
    )
}

/** A booking's whole ledger in one account shape, for a booking-level screen. */
internal fun List<FolioState>.bookingResult(): FolioResult {
    if (size == 1) return single().result()
    val sum = bookingBalance()
    val first = first().folio
    return FolioResult(
        sum.folioId,
        sum.bookingId,
        sum.status,
        if (sum.status == FolioStatus.OPEN.name) null else maxOfOrNull { requireNotNull(it.folio.closedAt) },
        sum.subtotal,
        sum.vat,
        sum.total,
        sum.paid,
        sum.balance,
        flatMap { state -> state.charges.map { it.result() } },
        flatMap { state -> state.payments.map { it.result() } },
        first.createdAt,
        maxOf { it.folio.updatedAt },
    )
}
