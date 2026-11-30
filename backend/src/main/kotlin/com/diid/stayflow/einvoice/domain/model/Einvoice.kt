package com.diid.stayflow.einvoice.domain.model

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

data class EinvoiceActorRef(
    val type: String,
    val id: String,
)

/** The accommodation an e-invoice call works in; [native] is false when another PMS owns its operations. */
data class EinvoiceAccommodation(
    val id: String,
    val timeZone: ZoneId,
    val native: Boolean,
) {
    fun today(now: Instant): LocalDate = now.atZone(timeZone).toLocalDate()
}

data class EinvoiceBuyer(
    val name: String,
    val legalName: String? = null,
    val taxCode: String? = null,
    val address: String? = null,
    val email: String? = null,
    val phone: String? = null,
)

/** Seller fields are copied from `einvoice.config` when the draft is created, so later edits do not rewrite it. */
data class EinvoiceSeller(
    val name: String?,
    val taxCode: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    val bankAccount: String?,
    val bankName: String?,
)

/**
 * Policies `einvoice.config` and `tax.vat` as a draft needs them; blank policy strings arrive as null and a blank
 * serial falls back to `1C<YY>TYY` when the draft is created.
 */
data class EinvoiceSettings(
    val issueMode: EinvoiceIssueMode,
    val provider: EinvoiceProvider?,
    val providerMode: ProviderMode,
    val seller: EinvoiceSeller,
    val serial: String?,
    val template: String?,
    val vatEnabled: Boolean,
    val vatPercent: Int,
)

data class EinvoiceLine(
    val id: String,
    val lineNo: Int,
    val description: String,
    val unit: String,
    val quantity: Int,
    val unitPrice: Long,
    val amount: Long,
    val vatPercent: Int?,
    val vatAmount: Long,
    val total: Long,
    val refType: String?,
    val refId: String?,
)

/** Provider-side progress of a MISA invoice; [outcomeUnknown] blocks every retry until a reconcile settles it. */
data class EinvoiceProviderState(
    val refId: String,
    val externalId: String? = null,
    val transactionId: String? = null,
    val outcomeUnknown: Boolean = false,
    val previewUrl: String? = null,
    val previewExpiresAt: Instant? = null,
    val reconcileAttempts: Int = 0,
    val nextReconcileAt: Instant? = null,
    val reconcileLeaseUntil: Instant? = null,
) {
    /**
     * MISA explicitly refused the draft or the invoice (E6): nothing of it is held in MISA any more, so the invoice
     * forgets the MISA ids and the next submission goes under [newRefId], never under the refused RefID.
     */
    fun rejected(newRefId: String) =
        copy(refId = newRefId, externalId = null, transactionId = null, outcomeUnknown = false, nextReconcileAt = null)

    /** MISA has no draft under the RefID (E7): the submission never arrived; a resend keeps the RefID, so MISA dedups it. */
    fun notReceived() = copy(externalId = null, transactionId = null, outcomeUnknown = false, nextReconcileAt = null)
}

data class Einvoice(
    val id: String,
    val accommodationId: String,
    val code: String,
    val bookingId: String?,
    val issueMode: EinvoiceIssueMode,
    val provider: EinvoiceProvider?,
    val status: EinvoiceStatus,
    val buyer: EinvoiceBuyer,
    val seller: EinvoiceSeller,
    val serial: String,
    val template: String?,
    val paymentMethod: String,
    val baseAmount: Long,
    val vatPercent: Int,
    val vatAmount: Long,
    val total: Long,
    val invoiceNo: String?,
    val lookupCode: String?,
    val lookupUrl: String?,
    val issuedAt: Instant?,
    val exportedAt: Instant?,
    val providerState: EinvoiceProviderState,
    val statusSource: EinvoiceStatusSource?,
    val cancelReason: String?,
    val note: String?,
    val version: Long,
    val createdBy: EinvoiceActorRef?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val lines: List<EinvoiceLine>,
    val folioId: String? = null,
) {
    /** True when the invoice is issued through the MISA API rather than exported for manual import. */
    val misaApi get() = issueMode == EinvoiceIssueMode.PROVIDER_API && provider == EinvoiceProvider.MISA
}
