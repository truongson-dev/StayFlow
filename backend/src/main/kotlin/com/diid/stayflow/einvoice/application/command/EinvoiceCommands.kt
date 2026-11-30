package com.diid.stayflow.einvoice.application.command

import java.time.Instant

/** The authenticated caller as the identity context reports it. */
data class EinvoiceActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

data class EinvoiceLineCommand(
    val description: String,
    val unit: String?,
    val quantity: Int?,
    val unitPrice: Long,
    val refType: String?,
    val refId: String?,
)

/**
 * Lines come from [lines], else from the booking's folio charges, else one "Dịch vụ lưu trú" line of the folio total
 * (or [baseAmount] without a booking). [vatPercent] defaults to `tax.vat.percent`; while `tax.vat` is disabled it
 * must be 0 or absent.
 */
data class CreateEinvoiceCommand(
    val accommodationId: String,
    val bookingId: String? = null,
    val buyerName: String? = null,
    val buyerLegalName: String? = null,
    val buyerTaxCode: String? = null,
    val buyerAddress: String? = null,
    val buyerEmail: String? = null,
    val buyerPhone: String? = null,
    val paymentMethod: String? = null,
    val vatPercent: Int? = null,
    val baseAmount: Long? = null,
    val lines: List<EinvoiceLineCommand>? = null,
    val note: String? = null,
    val folioId: String? = null,
)

/** Captured checkout policy: null percent means automatic VAT invoicing was disabled. */
data class CheckoutDraftVat(
    val percent: Int?,
)

/** Internal checkout request; queued work captures policy before the checkout transaction commits. */
data class CreateCheckoutDraftCommand(
    val accommodationId: String,
    val bookingId: String,
    val buyerName: String? = null,
    val capturedVat: CheckoutDraftVat? = null,
)

/** A PATCH field: absent keeps the stored value, a present [value] (possibly null) replaces it. */
data class FieldUpdate<T>(
    val value: T?,
)

data class UpdateEinvoiceCommand(
    val accommodationId: String,
    val id: String,
    val buyerName: FieldUpdate<String>? = null,
    val buyerLegalName: FieldUpdate<String>? = null,
    val buyerTaxCode: FieldUpdate<String>? = null,
    val buyerAddress: FieldUpdate<String>? = null,
    val buyerEmail: FieldUpdate<String>? = null,
    val buyerPhone: FieldUpdate<String>? = null,
    val paymentMethod: FieldUpdate<String>? = null,
    val note: FieldUpdate<String>? = null,
)

/** Delete, export, preview, issue and reconcile act on one invoice. */
data class EinvoiceCommand(
    val accommodationId: String,
    val id: String,
)

data class RecordManualIssueCommand(
    val accommodationId: String,
    val id: String,
    val serial: String,
    val invoiceNo: String,
    val lookupCode: String?,
    val lookupUrl: String?,
    val providerExternalId: String?,
    val issuedAt: Instant?,
)

data class CancelEinvoiceCommand(
    val accommodationId: String,
    val id: String,
    val reason: String?,
)

/**
 * MISA connection of an accommodation. [clientId], [clientSecret] and [password] are given together to replace the
 * stored secret, or all omitted to keep it.
 */
data class ProviderConfigCommand(
    val accommodationId: String,
    val endpoint: String,
    val enabled: Boolean,
    val taxCode: String,
    val username: String,
    val clientId: String?,
    val clientSecret: String?,
    val password: String?,
) {
    override fun toString() =
        "ProviderConfigCommand(accommodationId=$accommodationId, endpoint=$endpoint, enabled=$enabled, secret=${if (clientId == null) "keep" else "***"})"
}

data class VerifiedProviderConfigCommand(
    val config: ProviderConfigCommand,
    val challengeId: String,
    val code: String,
)

data class VerifiedConnectionTestCommand(
    val accommodationId: String,
    val challengeId: String,
    val code: String,
)
