package com.diid.stayflow.einvoice.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

/** A null [vatPercent] marks a line not subject to VAT (KCT). */
data class EinvoiceLineResponse(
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

data class EinvoiceActorResponse(
    val type: String,
    val id: String,
)

data class EinvoiceResponse(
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
    val createdBy: EinvoiceActorResponse?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val lines: List<EinvoiceLineResponse>,
    val folioId: String? = null,
)

data class EinvoicePageResponse(
    val items: List<EinvoiceResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class EinvoiceSummaryResponse(
    val total: Long,
    val byStatus: Map<String, Long>,
    val vatEnabled: Boolean,
    val vatPercent: Int,
)

/** Never carries the secret, only [hasSecret]. */
data class ProviderConfigResponse(
    val provider: String,
    val endpoint: String,
    val enabled: Boolean,
    val taxCode: String,
    val username: String,
    val hasSecret: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class ProviderChallengeResponse(
    val challengeId: String,
)

data class ProviderTemplateResponse(
    val serial: String,
    val template: String,
    val name: String,
)

data class ConnectionTestResponse(
    val connected: Boolean,
    val templates: List<ProviderTemplateResponse>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class EinvoiceErrorResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)
