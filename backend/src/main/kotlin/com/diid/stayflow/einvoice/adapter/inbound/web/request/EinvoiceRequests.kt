package com.diid.stayflow.einvoice.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.Instant

data class EinvoiceLineRequest(
    val description: String,
    val unit: String?,
    val quantity: Int?,
    val unitPrice: Long,
    val refType: String?,
    val refId: String?,
)

@JsonDeserialize(using = CreateEinvoiceRequestDeserializer::class)
data class CreateEinvoiceRequest(
    val bookingId: String?,
    val buyerName: String?,
    val buyerLegalName: String?,
    val buyerTaxCode: String?,
    val buyerAddress: String?,
    val buyerEmail: String?,
    val buyerPhone: String?,
    val paymentMethod: String?,
    val vatPercent: Int?,
    val baseAmount: Long?,
    val lines: List<EinvoiceLineRequest>?,
    val note: String?,
    val folioId: String? = null,
)

/** A PATCH value: a key absent from the body is null here; a key sent as JSON null is `Present(null)`. */
data class Present<T>(
    val value: T?,
)

@JsonDeserialize(using = UpdateEinvoiceRequestDeserializer::class)
data class UpdateEinvoiceRequest(
    val buyerName: Present<String>?,
    val buyerLegalName: Present<String>?,
    val buyerTaxCode: Present<String>?,
    val buyerAddress: Present<String>?,
    val buyerEmail: Present<String>?,
    val buyerPhone: Present<String>?,
    val paymentMethod: Present<String>?,
    val note: Present<String>?,
)

@JsonDeserialize(using = ManualIssueRequestDeserializer::class)
data class ManualIssueRequest(
    val serial: String,
    val invoiceNo: String,
    val lookupCode: String?,
    val lookupUrl: String?,
    val providerExternalId: String?,
    val issuedAt: Instant?,
)

@JsonDeserialize(using = CancelEinvoiceRequestDeserializer::class)
data class CancelEinvoiceRequest(
    val reason: String?,
)

/** Credentials are all-or-none; omitting all three keeps the stored secret. [toString] hides them. */
@JsonDeserialize(using = ProviderConfigRequestDeserializer::class)
class ProviderConfigRequest(
    val endpoint: String,
    val enabled: Boolean,
    val taxCode: String,
    val username: String,
    val clientId: String?,
    val clientSecret: String?,
    val password: String?,
    val challengeId: String?,
    val code: String?,
) {
    override fun toString() = "ProviderConfigRequest(endpoint=$endpoint, enabled=$enabled)"
}

@JsonDeserialize(using = ProviderVerificationRequestDeserializer::class)
class ProviderVerificationRequest(
    val challengeId: String,
    val code: String,
) {
    override fun toString() = "ProviderVerificationRequest(challengeId=$challengeId)"
}
