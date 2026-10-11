package com.diid.stayflow.billing.domain.model

import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.invalid
import com.diid.stayflow.billing.domain.exception.invalidField
import java.time.Instant

enum class PaymentKind {
    PAYMENT,
    REFUND,
}

enum class PaymentIdempotencySource { CLIENT, INTERNAL }

/** Client retry key of a money write; the fingerprint binds the key to one request. */
data class PaymentIdempotency(
    val key: String,
    val fingerprint: String,
    val source: PaymentIdempotencySource = PaymentIdempotencySource.CLIENT,
) {
    init {
        requireKey(key)
        if (fingerprint.isBlank()) invalid("Missing request fingerprint")
    }

    /**
     * This key is a [closureKey]: the one mark of the transfer a closing booking made by itself. A desk's "Chuyển công nợ"
     * never carries it, because a client key is never INTERNAL.
     */
    val closesBooking: Boolean get() = source == PaymentIdempotencySource.INTERNAL && key.startsWith(BOOKING_CLOSURE)

    /** Same key: the same request replays the stored payment, another request is a conflict. */
    fun requireSameRequest(other: PaymentIdempotency) {
        if (other.source != source || other.fingerprint != fingerprint) {
            conflict("Idempotency-Key was already used for a different request", "BILLING_IDEMPOTENCY_CONFLICT")
        }
    }

    companion object {
        const val MAX_KEY = 200
        private const val BOOKING_CLOSURE = "booking-closure:"
        private const val BOOKING_CLOSURE_RETURN = "booking-closure-return:"

        fun requireKey(key: String) {
            if (key.isBlank() || key.length > MAX_KEY) invalidField("Idempotency-Key", "Idempotency-Key must be 1-$MAX_KEY characters")
        }

        /** Each closure writes its own key, because a reinstated booking can close again. */
        fun closureKey(
            bookingId: String,
            at: Instant,
        ) = "$BOOKING_CLOSURE$bookingId:${at.toEpochMilli()}"

        /** One per closure transfer: its debt owes nothing once it returned, and the key refuses a second return. */
        fun closureReturnKey(transferId: String) = "$BOOKING_CLOSURE_RETURN$transferId"
    }
}

/**
 * Whom to call about a transferred balance, as the desk gave it. Finance owns the rules of a debt contact and keeps it
 * on the debt; a blank part means absent, so a contact with no part at all is none. [personal] marks a guest's own
 * contact, which finance holds only until the debt finishes.
 */
data class ReceivableContact(
    val name: String?,
    val phone: String?,
    val email: String?,
    val personal: Boolean = false,
) {
    companion object {
        /** A guest's profile contact; it marks the debt as personal even when the guest left neither part. */
        fun guest(
            phone: String?,
            email: String?,
        ) = ReceivableContact(null, phone?.trim()?.ifEmpty { null }, email?.trim()?.ifEmpty { null }, personal = true)

        fun of(
            name: String?,
            phone: String?,
            email: String?,
        ): ReceivableContact? {
            val parts = listOf(name, phone, email).map { it?.trim()?.ifEmpty { null } }
            return if (parts.all { it == null }) null else ReceivableContact(parts[0], parts[1], parts[2])
        }
    }
}

/**
 * Validated money of a payment or refund before its cash line or receivable exists. [debtor] names who owes a
 * DIRECT_BILL transfer and [contact] how to reach them; they are only set through [transfer].
 */
data class PaymentRequest(
    val kind: PaymentKind,
    val method: PaymentMethod,
    val amount: Long,
    val reference: String?,
    val note: String?,
    val debtor: String? = null,
    val sourcePaymentId: String? = null,
    val contact: ReceivableContact? = null,
) {
    init {
        if (sourcePaymentId != null &&
            (sourcePaymentId.isBlank() || kind != PaymentKind.REFUND || method !in setOf(PaymentMethod.CASH, PaymentMethod.BANK_TRANSFER))
        ) {
            invalidField("sourcePaymentId", "A settled receivable refund requires CASH or BANK_TRANSFER")
        }
        if (amount < 1) invalidField("amount", "Amount must be at least 1")
        if ((debtor != null) != (kind == PaymentKind.PAYMENT && method == PaymentMethod.DIRECT_BILL)) {
            invalid("Only a balance transfer names a debtor")
        }
        if (contact != null && debtor == null) invalid("Only a balance transfer names a contact")
    }

    companion object {
        /** A desk payment or refund; a DIRECT_BILL payment only comes from [transfer]. */
        fun of(
            kind: PaymentKind,
            method: String,
            amount: Long,
            reference: String?,
            note: String?,
            sourcePaymentId: String? = null,
        ): PaymentRequest {
            val parsed = PaymentMethod.parse(method)
            if (kind == PaymentKind.PAYMENT && parsed == PaymentMethod.DIRECT_BILL) {
                invalidField("method", "Transfer the balance to receivables instead")
            }
            return PaymentRequest(
                kind,
                parsed,
                amount,
                optionalText(reference, "reference", BillingTextLimits.REFERENCE),
                optionalText(note, if (kind == PaymentKind.REFUND) "reason" else "note", BillingTextLimits.NOTE)
                    ?: if (kind == PaymentKind.REFUND) invalidField("reason", "reason is required") else null,
                sourcePaymentId = sourcePaymentId,
            )
        }

        /** "Chuyển công nợ": the remaining balance ([amount]) is settled by a receivable of [partyName]. */
        fun transfer(
            amount: Long,
            partyName: String?,
            note: String?,
            contact: ReceivableContact? = null,
        ) = PaymentRequest(
            PaymentKind.PAYMENT,
            PaymentMethod.DIRECT_BILL,
            amount,
            null,
            optionalText(note, "note", BillingTextLimits.NOTE),
            requiredText(partyName, "partyName", BillingTextLimits.PARTY_NAME),
            contact = contact,
        )
    }
}

/**
 * Money received for (PAYMENT) or returned from (REFUND) a folio. Money through the desk is mirrored by exactly one
 * cash book line ([cashEntryId]); a payment on account ([PaymentMethod.onAccount]) is backed by the finance
 * receivable it opened, and a refund on account by the receivable it credited ([debtId]). An explicit refund of
 * collected receivable money carries both references and [sourcePaymentId], retaining its funding provenance.
 * OTA_COLLECT payments taken before 0.1.2 keep their cash line.
 */
data class Payment(
    val id: String,
    val accommodationId: String,
    val folioId: String,
    val kind: PaymentKind,
    val method: PaymentMethod,
    val amount: Long,
    val idempotency: PaymentIdempotency,
    val reference: String?,
    val note: String?,
    val cashEntryId: String?,
    val cashShiftId: String?,
    val debtId: String?,
    val receivedBy: BillingActorRef,
    val paidAt: Instant,
    val createdAt: Instant,
    val updatedAt: Instant,
    val sourcePaymentId: String? = null,
    /** Label only: the one room this money was taken for, null for the whole group. It never splits the amount. */
    val reservationId: String? = null,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || folioId.isBlank()) invalid("Invalid payment")
        if (reservationId?.isBlank() == true) invalid("Invalid payment room")
        if (amount < 1) invalidField("amount", "Amount must be at least 1")
        if (sourcePaymentId != null) {
            if (sourcePaymentId.isBlank() || kind != PaymentKind.REFUND || method !in
                setOf(
                    PaymentMethod.CASH,
                    PaymentMethod.BANK_TRANSFER,
                ) ||
                cashEntryId.isNullOrBlank() || debtId.isNullOrBlank()
            ) {
                invalid("Invalid settled receivable refund backing")
            }
        } else {
            if ((cashEntryId == null) == (debtId == null) || cashEntryId?.isBlank() == true || debtId?.isBlank() == true) {
                invalid("A payment is backed by one cash line or one receivable")
            }
            if (debtId != null && (cashShiftId != null || !method.onAccount)) invalid("Only a payment on account has a receivable")
            if (method == PaymentMethod.DIRECT_BILL && debtId == null) invalid("A balance transfer needs its receivable")
        }
    }

    val signedAmount: Long get() = if (kind == PaymentKind.PAYMENT) amount else -amount

    /** Funds originating from a receivable, including an explicit payout after collection. */
    val onAccount: Boolean get() = debtId != null

    companion object {
        fun record(
            id: String,
            folio: Folio,
            request: PaymentRequest,
            idempotency: PaymentIdempotency,
            backing: PaymentBacking,
            actor: BillingActorRef,
            now: Instant,
            reservationId: String? = null,
        ) = Payment(
            id,
            folio.accommodationId,
            folio.id,
            request.kind,
            request.method,
            request.amount,
            idempotency,
            request.reference,
            request.note,
            (backing as? PaymentBacking.Cash)?.entryId ?: (backing as? PaymentBacking.SettledReceivable)?.entryId,
            (backing as? PaymentBacking.Cash)?.shiftId ?: (backing as? PaymentBacking.SettledReceivable)?.shiftId,
            (backing as? PaymentBacking.Receivable)?.debtId ?: (backing as? PaymentBacking.SettledReceivable)?.debtId,
            actor,
            now,
            now,
            now,
            request.sourcePaymentId,
            reservationId,
        )
    }
}

/** What a new payment is written against: the cash book line finance recorded, or a receivable it opened or credited. */
sealed interface PaymentBacking {
    data class SettledReceivable(
        val debtId: String,
        val entryId: String,
        val shiftId: String?,
    ) : PaymentBacking

    data class Cash(
        val entryId: String,
        val shiftId: String?,
    ) : PaymentBacking

    data class Receivable(
        val debtId: String,
    ) : PaymentBacking
}
