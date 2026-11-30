package com.diid.stayflow.einvoice.domain.model

import java.time.Instant

enum class ProviderAction { TOKEN, TEMPLATES, PREVIEW, ISSUE, STATUS, PUBLISH_VIEW, RECONCILE, CONNECTION_TEST }

enum class ProviderAttemptStatus { SUCCEEDED, FAILED }

/** One MISA call; [request] and [response] are summaries without credentials or buyer data. */
data class ProviderAttempt(
    val id: String,
    val accommodationId: String,
    val einvoiceId: String?,
    val action: ProviderAction,
    val mode: ProviderMode,
    val status: ProviderAttemptStatus,
    val request: Map<String, Any?>,
    val response: Map<String, Any?>,
    val errorCode: String?,
    val errorMessage: String?,
    val createdAt: Instant,
)

/** MISA credentials kept sealed in `integration_configs.secret_ref`; [toString] never prints them. */
class ProviderSecret(
    val clientId: String,
    val clientSecret: String,
    val password: String,
) {
    override fun toString() = "ProviderSecret(***)"
}

/** `integration_configs` row of provider MISA: [endpoint] is the Developer API base URL. */
data class ProviderConfig(
    val id: String,
    val accommodationId: String,
    val endpoint: String,
    val enabled: Boolean,
    val taxCode: String,
    val username: String,
    val secretRef: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    override fun toString() = "ProviderConfig(id=$id, accommodationId=$accommodationId, endpoint=$endpoint, enabled=$enabled)"
}
