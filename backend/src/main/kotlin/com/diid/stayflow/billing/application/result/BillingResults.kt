package com.diid.stayflow.billing.application.result

import java.time.Instant
import java.time.LocalDate

data class BillingActorResult(
    val type: String,
    val id: String,
)

data class FolioChargeResult(
    val id: String,
    val type: String,
    val description: String,
    val quantity: Int,
    val unitAmount: Long,
    val amount: Long,
    val vatPercent: Int?,
    val vatAmount: Long,
    val refType: String?,
    val refId: String?,
    val createdBy: BillingActorResult?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val originReservationId: String,
)

data class PaymentResult(
    val id: String,
    val folioId: String,
    val kind: String,
    val method: String,
    val amount: Long,
    val reference: String?,
    val note: String?,
    val cashEntryId: String?,
    val cashShiftId: String?,
    val debtId: String?,
    val receivedBy: BillingActorResult,
    val paidAt: Instant,
    val sourcePaymentId: String? = null,
    val reservationId: String? = null,
)

/** `subtotal` (before VAT), `vat`, `total = subtotal + vat`, `paid` and `balance` are computed from the lines on every read. */
data class FolioResult(
    val id: String,
    val bookingId: String?,
    val status: String,
    val closedAt: Instant?,
    val subtotal: Long,
    val vat: Long,
    val total: Long,
    val paid: Long,
    val balance: Long,
    val charges: List<FolioChargeResult>,
    val payments: List<PaymentResult>,
    val createdAt: Instant,
    val updatedAt: Instant,
    val settledReceivableRefundSources: List<SettledReceivableRefundSourceResult> = emptyList(),
    val transfers: List<FolioTransferResult> = emptyList(),
    /** Already collected by housekeeping, not yet received at reception; excluded from the amount to collect again. */
    val pendingCashAmount: Long = 0,
)

/** Money of [paymentId] that moved between two folios of a booking; no new money came in or went out. */
data class FolioTransferResult(
    val id: String,
    val paymentId: String,
    val method: String,
    val fromFolioId: String,
    val toFolioId: String,
    val amount: Long,
    val createdAt: Instant,
)

/** An OPEN folio of a booking ([bookingId]) or of walk-ins ([reservationIds]), with what it took and what is still owed. */
data class OpenFolioResult(
    val folioId: String,
    val bookingId: String?,
    val reservationIds: List<String>,
    val paid: Long,
    val balance: Long,
)

data class FolioBalanceResult(
    val folioId: String,
    val bookingId: String?,
    val status: String,
    val subtotal: Long,
    val vat: Long,
    val total: Long,
    val paid: Long,
    val balance: Long,
)

/**
 * Money a folio took or gave back at or after a time, all positive amounts: [collected] payments other than a
 * DIRECT_BILL transfer, [transferred] DIRECT_BILL transfers to a debtor's receivable, [refunded] refunds; [lastAt] is the
 * latest of them and [firstAt] the earliest, null when none. A booking without a folio moved nothing.
 */
data class FolioMovementsResult(
    val collected: Long,
    val transferred: Long,
    val refunded: Long,
    val lastAt: Instant?,
    val firstAt: Instant? = null,
)

/** [idempotent] is true when the Idempotency-Key replayed a stored payment. */
data class PaymentRecordResult(
    val payment: PaymentResult,
    val balance: Long,
    val idempotent: Boolean,
)

/** [created] is false when a line with the same type and ref already existed and was returned unchanged. */
data class PostedChargeResult(
    val charge: FolioChargeResult,
    val created: Boolean,
    val balance: FolioBalanceResult,
)

/** [kept] is the money paid that the cancellation turned into CANCELLATION_FEE lines. */
data class CancelledFolioResult(
    val kept: Long,
    val balance: FolioBalanceResult,
)

/**
 * A reversed check-in's folio: [postedCharges] lines and [payments] money moves written since the check-in stop it and
 * nothing changed; otherwise [reversedEarlyCheckIn] is the gross early check-in surcharge taken off.
 */
data class ReversedCheckInChargesResult(
    val postedCharges: Int,
    val payments: Int,
    val reversedEarlyCheckIn: Long,
)

/** [reversedFee] is the kept money taken off the folio, net of the legacy waivers taken off with it. */
data class ReinstatedFolioResult(
    val reversedFee: Long,
    val balance: FolioBalanceResult,
)

/**
 * Pre-VAT sum and VAT of the [type] lines a booking received on business date [postedOn]; [feeWaiver] marks the
 * ADJUSTMENT lines that waive no-show and cancellation fees.
 */
data class PostedChargeFactResult(
    val bookingId: String?,
    val postedOn: LocalDate,
    val type: String,
    val amount: Long,
    val vat: Long,
    val feeWaiver: Boolean = false,
    val reservationId: String? = null,
)

/** The ROOM and DISCOUNT lines of a booking's folio; [discount] ≤ 0. */
data class RoomChargeFactResult(
    val bookingId: String?,
    val room: Long,
    val roomVat: Long,
    val discount: Long,
    val discountVat: Long,
    val reservationId: String? = null,
)

data class PostedRevenueFactsResult(
    val lines: List<PostedChargeFactResult>,
    val rooms: List<RoomChargeFactResult>,
)

data class SettledReceivableRefundSourceResult(
    val sourcePaymentId: String,
    val debtId: String,
    val partyName: String,
    val method: String,
    val settledRefundable: Long,
)
