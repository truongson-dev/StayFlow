package com.diid.stayflow.billing.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class BillingActorResponse(
    val type: String,
    val id: String,
)

/** [amount] is before VAT; a null [vatPercent] marks a line not subject to VAT (KCT). [originReservationId] is the room it belongs to. */
data class FolioChargeResponse(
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
    val createdBy: BillingActorResponse?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val originReservationId: String,
)

/**
 * Money through the desk carries its [cashEntryId]; a payment or refund on account carries its receivable's [debtId].
 * [reservationId] labels the one room it was taken for; null means the whole group.
 */
data class PaymentResponse(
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
    val receivedBy: BillingActorResponse,
    val paidAt: Instant,
    val sourcePaymentId: String? = null,
    val reservationId: String? = null,
)

data class FolioResponse(
    val id: String,
    val bookingId: String?,
    val status: String,
    val closedAt: Instant?,
    val subtotal: Long,
    val vat: Long,
    val total: Long,
    val paid: Long,
    val balance: Long,
    val charges: List<FolioChargeResponse>,
    val payments: List<PaymentResponse>,
    val createdAt: Instant,
    val updatedAt: Instant,
    val settledReceivableRefundSources: List<SettledReceivableRefundSourceResponse> = emptyList(),
    val transfers: List<FolioTransferResponse> = emptyList(),
    val pendingCashAmount: Long = 0,
)

data class FolioTransferResponse(
    val id: String,
    val paymentId: String,
    val method: String,
    val fromFolioId: String,
    val toFolioId: String,
    val amount: Long,
    val createdAt: Instant,
)

data class PaymentRecordResponse(
    val payment: PaymentResponse,
    val balance: Long,
    val idempotent: Boolean,
)

/** Clients translate [code] with [params]; [message] is English developer text. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class BillingErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)

data class SettledReceivableRefundSourceResponse(
    val sourcePaymentId: String,
    val debtId: String,
    val partyName: String,
    val method: String,
    val settledRefundable: Long,
)
