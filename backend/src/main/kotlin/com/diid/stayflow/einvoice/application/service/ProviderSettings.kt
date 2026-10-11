package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.ProviderConfigCommand
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceVerificationAction
import com.diid.stayflow.einvoice.application.result.ProviderConfigResult
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.model.EinvoiceProvider
import com.diid.stayflow.einvoice.domain.model.ProviderConfig
import com.diid.stayflow.einvoice.domain.model.ProviderSecret
import com.diid.stayflow.einvoice.domain.service.EinvoiceInput
import java.security.MessageDigest

/** A validated MISA connection request; [secret] is null to keep the stored credentials. */
class ProviderSettingsInput(
    val endpoint: String,
    val enabled: Boolean,
    val taxCode: String,
    val username: String,
    val secret: ProviderSecret?,
) {
    override fun toString() = "ProviderSettingsInput(endpoint=$endpoint, enabled=$enabled)"
}

/**
 * Validation and OTP binding of the MISA connection. [allowedEndpoints] is the operator-configured list of MISA
 * Developer API base URLs, so a stored config can never point the server at another host.
 */
class ProviderSettings(
    allowedEndpoints: Collection<String>,
) {
    private val allowed = allowedEndpoints.map(::normalize).filter { it.isNotEmpty() }.toSet()

    fun validate(command: ProviderConfigCommand): ProviderSettingsInput {
        val endpoint = normalize(EinvoiceInput.required("endpoint", command.endpoint, 500))
        if (endpoint !in allowed) invalidField("endpoint", "endpoint is not an allowed MISA endpoint")
        val parts = listOf(command.clientId, command.clientSecret, command.password)
        val secret =
            if (parts.all { it == null }) {
                null
            } else {
                ProviderSecret(
                    EinvoiceInput.required("clientId", command.clientId, 200),
                    EinvoiceInput.required("clientSecret", command.clientSecret, 500),
                    EinvoiceInput.required("password", command.password, 200),
                )
            }
        return ProviderSettingsInput(
            endpoint,
            command.enabled,
            EinvoiceInput.required("taxCode", command.taxCode, 20),
            EinvoiceInput.required("username", command.username, 120),
            secret,
        )
    }

    fun requireSecret(
        input: ProviderSettingsInput,
        stored: ProviderConfig?,
    ) {
        if (input.secret == null && stored?.secretRef == null) invalidField("clientId", "MISA credentials are required")
    }

    /**
     * Length-prefixed binding of the actor, the requested change and the stored state; the new secret enters only as
     * a SHA-256 digest.
     */
    fun material(
        purpose: String,
        actorType: String,
        actorId: String,
        actorAccommodationId: String?,
        accommodationId: String,
        input: ProviderSettingsInput?,
        stored: ProviderConfig?,
    ): EinvoiceVerificationAction {
        val change =
            input?.let {
                listOf(it.endpoint, it.enabled, it.taxCode, it.username, it.secret?.let(::digest) ?: "KEEP")
            } ?: emptyList()
        val state = stored?.let { listOf(it.id, it.updatedAt, it.secretRef != null) } ?: listOf("ABSENT")
        val binding =
            (
                listOf("einvoice-provider:v1", purpose, actorType, actorId, actorAccommodationId ?: "", accommodationId) + change +
                    state
            ).joinToString("") { value -> value.toString().let { "${it.length}:$it" } }
        return EinvoiceVerificationAction("einvoice.provider.${purpose.lowercase()}", accommodationId, binding)
    }

    fun result(config: ProviderConfig) =
        ProviderConfigResult(
            EinvoiceProvider.MISA.name,
            config.endpoint,
            config.enabled,
            config.taxCode,
            config.username,
            config.secretRef != null,
            config.createdAt,
            config.updatedAt,
        )

    private fun digest(secret: ProviderSecret): String {
        val canonical = listOf(secret.clientId, secret.clientSecret, secret.password).joinToString("") { "${it.length}:$it" }
        return MessageDigest
            .getInstance("SHA-256")
            .digest(canonical.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    private fun normalize(endpoint: String) = endpoint.trim().trimEnd('/')
}
