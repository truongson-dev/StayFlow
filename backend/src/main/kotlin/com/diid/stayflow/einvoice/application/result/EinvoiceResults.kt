package com.diid.stayflow.einvoice.application.result

import java.time.Instant

data class EinvoiceLineResult(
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

data class EinvoiceActorResult(
    val type: String,
    val id: String,
)

data class EinvoiceResult(
    val id: String,
    val code: String,
    val bookingId: String?,
    val bookingCode: String?,
    val issueMode: String,
    val provider: String?,
    val status: String,
    val statusSource: String?,
    val buyerName: String,
    val buyerLegalName: String?,
    val buyerTaxCode: String?,
    val buyerAddress: String?,
    val buyerEmail: String?,
    val buyerPhone: String?,
    val sellerName: String?,
    val sellerTaxCode: String?,
    val sellerAddress: String?,
    val sellerPhone: String?,
    val sellerEmail: String?,
    val sellerBankAccount: String?,
    val sellerBankName: String?,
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
    val providerRefId: String,
    val providerExternalId: String?,
    val providerTransactionId: String?,
    val providerOutcomeUnknown: Boolean,
    val previewUrl: String?,
    val previewExpiresAt: Instant?,
    val reconcileAttempts: Int,
    val nextReconcileAt: Instant?,
    val cancelReason: String?,
    val note: String?,
    val version: Long,
    val createdBy: EinvoiceActorResult?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val lines: List<EinvoiceLineResult>,
    val folioId: String? = null,
)

data class EinvoicePageResult(
    val items: List<EinvoiceResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

/**
 * Counts over every invoice of the accommodation; every status is present, zero when unused. [vatEnabled] and
 * [vatPercent] are the effective `tax.vat` a new draft starts from.
 */
data class EinvoiceSummaryResult(
    val total: Long,
    val byStatus: Map<String, Long>,
    val vatEnabled: Boolean,
    val vatPercent: Int,
)

class EinvoiceExportResult(
    val fileName: String,
    val content: ByteArray,
)

/** Never carries the secret, only whether one is stored. */
data class ProviderConfigResult(
    val provider: String,
    val endpoint: String,
    val enabled: Boolean,
    val taxCode: String,
    val username: String,
    val hasSecret: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class ProviderChallengeResult(
    val challengeId: String,
)

data class ProviderTemplateResult(
    val serial: String,
    val template: String,
    val name: String,
)

data class ConnectionTestResult(
    val connected: Boolean,
    val templates: List<ProviderTemplateResult>,
)
