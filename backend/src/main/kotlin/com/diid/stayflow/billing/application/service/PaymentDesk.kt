package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingCashBook
import com.diid.stayflow.billing.application.port.outbound.BillingHolds
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.PaymentCashLine
import com.diid.stayflow.billing.application.port.outbound.PaymentReceivable
import com.diid.stayflow.billing.application.port.outbound.SettledReceivablePayout
import com.diid.stayflow.billing.application.result.PaymentRecordResult
import com.diid.stayflow.billing.application.result.PaymentResult
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.BillingTextLimits
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentBacking
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.model.PaymentRequest
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.PaymentRepository
import com.diid.stayflow.billing.domain.service.BillingPolicy
import java.util.UUID

/**
 * Payments and refunds: the key is looked up first, then again under the `(accommodation, key)` advisory lock;
 * the folio is locked `FOR UPDATE` and finance records the cash line in the same transaction. A payment on account
 * (OTA_COLLECT, DIRECT_BILL) opens a finance receivable instead and a refund on account credits it: no cash line,
 * no shift gate, nothing in the drawer.
 */
class PaymentDesk(
    private val locks: BillingLocks,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val payments: PaymentRepository,
    private val bookings: BillingBookings,
    private val holds: BillingHolds,
    private val cash: BillingCashBook,
    private val receivables: BillingReceivables,
    private val policy: BillingPolicy,
    private val closure: FolioClosure,
    private val reservations: ReservationFolios,
) {
    fun take(
        scope: BillingScope,
        bookingId: String,
        idempotencyKey: String,
        request: PaymentRequest,
        source: PaymentIdempotencySource = PaymentIdempotencySource.CLIENT,
    ): PaymentRecordResult {
        // A retry of a request that landed before the group split still finds its payment.
        val idempotency = idempotency(bookingId, idempotencyKey, request, null, source)
        replay(scope.id, idempotency)?.let { return it }
        return takeOnFolio(scope, ledger.require(scope.id, bookingId), idempotency, request, null, holdOf = bookingId) {
            bookings.find(scope.id, bookingId) ?: missing("Booking not found")
        }
    }

    /**
     * A payment on a HOLD confirms it, so a deposit keeps the room. Call it before locking the folio: the booking
     * is locked first, as on cancel. An expired hold is never revived, so its payment is refused.
     */
    fun secureHold(
        scope: BillingScope,
        bookingId: String?,
        request: PaymentRequest,
    ) {
        if (bookingId == null || request.kind != PaymentKind.PAYMENT) return
        if (bookings.find(scope.id, bookingId)?.status != BillingAccountStatus.HOLD) return
        if (!holds.confirmPaid(scope.id, bookingId)) {
            conflict("The hold has expired", "BILLING_PAYMENT_NOT_ALLOWED", mapOf("status" to "HOLD", "reason" to "HOLD_EXPIRED"))
        }
    }

    /** The caller holds the folio lock, so it has already called [secureHold]. */
    fun takeFolio(
        scope: BillingScope,
        folio: Folio,
        account: BillingAccount,
        idempotencyKey: String,
        request: PaymentRequest,
        reservationId: String?,
        source: PaymentIdempotencySource = PaymentIdempotencySource.CLIENT,
    ): PaymentRecordResult =
        takeOnFolio(
            scope,
            folio,
            idempotency(folio.bookingId ?: folio.id, idempotencyKey, request, reservationId, source),
            request,
            reservationId,
        ) {
            account
        }

    /** A key is bound to the booking, never to one of its folios: money stays put while a group splits around it. */
    private fun idempotency(
        accountId: String,
        idempotencyKey: String,
        request: PaymentRequest,
        reservationId: String?,
        source: PaymentIdempotencySource,
    ): PaymentIdempotency {
        PaymentIdempotency.requireKey(idempotencyKey)
        // A transfer also binds the key to its debtor and any contact; every other request keeps the contract 04 §1 fingerprint.
        val fields =
            listOfNotNull<Any>(
                accountId,
                request.kind,
                request.method,
                request.amount,
                request.debtor,
                request.sourcePaymentId,
                reservationId,
                request.contact?.let { fingerprint(it.name, it.phone, it.email) },
            )
        return PaymentIdempotency(idempotencyKey, fingerprint(*fields.toTypedArray()), source)
    }

    private fun takeOnFolio(
        scope: BillingScope,
        folio: Folio,
        idempotency: PaymentIdempotency,
        request: PaymentRequest,
        reservationId: String?,
        holdOf: String? = null,
        account: () -> BillingAccount,
    ): PaymentRecordResult {
        replay(scope.id, idempotency)?.let { return it }
        locks.acquire(scope.id, "billing:payment:${idempotency.source}:${idempotency.key}")
        replay(scope.id, idempotency)?.let { return it }

        secureHold(scope, holdOf, request)
        val state = ledger.byId(scope.id, folio.id, lock = true)
        val booking = account()
        val settlementBalance = state.balance
        val eligiblePayments = state.funds
        val actor = scope.author()
        val paymentId = UUID.randomUUID().toString()
        val backing =
            when {
                request.kind == PaymentKind.PAYMENT -> {
                    val purpose = policy.payable(state.folio, booking, settlementBalance, request.amount)
                    if (request.method.onAccount) {
                        if (request.method == PaymentMethod.DIRECT_BILL) {
                            val pending = reservations.pendingCash(state)
                            if (pending > 0L) {
                                conflict(
                                    "Receive the service cash held by staff before transferring the remaining balance",
                                    "BILLING_FOLIO_SERVICE_CASH_PENDING",
                                    mapOf("amount" to pending),
                                )
                            }
                        }
                        val debtor = policy.debtor(booking, settlementBalance, request)
                        PaymentBacking.Receivable(receivables.open(receivable(scope.id, booking, paymentId, request, debtor, actor)))
                    } else {
                        money(PaymentCashLine(scope.id, paymentId, purpose, request.method, request.amount, booking.code, actor))
                    }
                }

                request.sourcePaymentId != null -> {
                    state.folio.requireOpen()
                    val original =
                        eligiblePayments.singleOrNull { it.id == request.sourcePaymentId && it.kind == PaymentKind.PAYMENT && it.onAccount }
                            ?: conflict("Choose a collected receivable of this folio", "BILLING_REFUND_SOURCE_UNAVAILABLE")
                    val source =
                        receivables.balances(scope.id, setOf(original.id), lock = true)[original.id]
                            ?: conflict("The selected receivable is unavailable", "BILLING_REFUND_SOURCE_UNAVAILABLE")
                    val maximum = minOf(settlementBalance.overpayment, source.settled, state.heldFrom(original))
                    if (request.amount > maximum) {
                        conflict(
                            "Refund exceeds available collected funds",
                            "BILLING_REFUND_EXCEEDS_OVERPAYMENT",
                            mapOf("overpayment" to maximum),
                        )
                    }
                    val returned =
                        receivables.refund(
                            SettledReceivablePayout(
                                scope.id,
                                original.id,
                                paymentId,
                                request.amount,
                                request.method.name,
                                request.note,
                                actor,
                            ),
                        )
                    PaymentBacking.SettledReceivable(returned.debtId, returned.cashEntryId, returned.cashShiftId)
                }

                request.method.onAccount -> {
                    val sources = eligiblePayments.filter { it.kind == PaymentKind.PAYMENT && it.method == request.method && it.onAccount }
                    val remaining = receivables.remaining(scope.id, sources.map { it.id }.toSet())
                    val target =
                        policy.creditable(
                            state.folio,
                            settlementBalance,
                            eligiblePayments,
                            request.method,
                            request.amount,
                            remaining,
                        )
                    receivables.credit(scope.id, target.id, request.amount)
                    PaymentBacking.Receivable(requireNotNull(target.debtId))
                }

                else -> {
                    val purpose = policy.refundable(state.folio, settlementBalance, request.amount)
                    if (request.amount > state.balance.received) {
                        conflict("Refund exceeds the folio's received money", "BILLING_REFUND_EXCEEDS_OVERPAYMENT")
                    }
                    money(PaymentCashLine(scope.id, paymentId, purpose, request.method, request.amount, booking.code, actor))
                }
            }
        val payment = Payment.record(paymentId, state.folio, request, idempotency, backing, actor, scope.now, reservationId)
        payments.insert(payment)
        val balance = state.balance.with(payment)
        if (policy.closesAfterSettlement(booking, balance) &&
            closure.canClose(state.with(payments = state.payments + payment), rejectUnsettled = false)
        ) {
            folios.update(state.folio.close(balance, scope.now))
        }
        return PaymentRecordResult(payment.result(), balance.balance, false)
    }

    /**
     * What a reinstated no-show's closures moved to receivables comes back to [state]'s folio: each closure transfer gives
     * back what its own debt still owes, read under that debt's lock. Finance voids a debt nobody paid and finishes a
     * part-paid one, and a refund on account takes the amount off the folio's paid money, so the folio owes it again and
     * what the debtor paid stays paid. Nothing was overpaid here, so the ceiling of a desk refund
     * ([BillingPolicy.creditable]) does not apply. A debt the desk transferred by hand stays. The caller holds the folio
     * lock; a repeat finds nothing left to return.
     */
    fun returnClosedBalance(
        scope: BillingScope,
        state: FolioState,
    ): List<PaymentResult> {
        val transfers = state.funds.filter { it.idempotency.closesBooking }
        if (transfers.isEmpty()) return emptyList()
        val owed = receivables.remaining(scope.id, transfers.map { it.id }.toSet())
        return transfers.mapNotNull { transfer ->
            owed[transfer.id]?.takeIf { it > 0 }?.let { amount -> returnTransfer(scope, state.folio, transfer, amount).result() }
        }
    }

    private fun returnTransfer(
        scope: BillingScope,
        folio: Folio,
        transfer: Payment,
        amount: Long,
    ): Payment {
        val request = PaymentRequest.of(PaymentKind.REFUND, transfer.method.name, amount, null, CLOSURE_RETURN_NOTE)
        val idempotency =
            idempotency(
                folio.bookingId ?: folio.id,
                PaymentIdempotency.closureReturnKey(transfer.id),
                request,
                null,
                PaymentIdempotencySource.INTERNAL,
            )
        receivables.credit(scope.id, transfer.id, amount)
        val backing = PaymentBacking.Receivable(requireNotNull(transfer.debtId))
        val payment = Payment.record(UUID.randomUUID().toString(), folio, request, idempotency, backing, scope.author(), scope.now)
        payments.insert(payment)
        return payment
    }

    private fun money(line: PaymentCashLine) = cash.record(line).let { PaymentBacking.Cash(it.entryId, it.shiftId) }

    /** The debt note leads with the booking code, so the debts list tells which stay it came from. */
    private fun receivable(
        accommodationId: String,
        booking: BillingAccount,
        paymentId: String,
        request: PaymentRequest,
        debtor: String,
        actor: BillingActorRef,
    ) = PaymentReceivable(
        accommodationId,
        booking.bookingId,
        paymentId,
        request.amount,
        debtor,
        listOfNotNull(booking.code, request.reference, request.note).joinToString(" · ").take(BillingTextLimits.NOTE),
        actor,
        request.contact,
    )

    /** The fingerprint names the booking, so a stored payment with the same fingerprint belongs to the same account. */
    private fun replay(
        accommodationId: String,
        idempotency: PaymentIdempotency,
    ): PaymentRecordResult? {
        val stored = payments.findByKey(accommodationId, idempotency.key, idempotency.source) ?: return null
        stored.idempotency.requireSameRequest(idempotency)
        val folio = folios.findById(accommodationId, stored.folioId) ?: missing("Folio not found")
        return PaymentRecordResult(stored.result(), ledger.state(folio).balance.balance, true)
    }

    private companion object {
        const val CLOSURE_RETURN_NOTE = "Khôi phục đặt phòng: phần công nợ chưa thu trở lại chi phí"
    }
}
