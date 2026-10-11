package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderLocks
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSecretSealer
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.MisaConnection
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.domain.exception.providerNotConfigured
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.ProviderAction
import com.diid.stayflow.einvoice.domain.model.ProviderAttempt
import com.diid.stayflow.einvoice.domain.model.ProviderAttemptStatus
import com.diid.stayflow.einvoice.domain.model.ProviderMode
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderAttemptRepository
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository
import java.time.Clock
import java.util.UUID

/**
 * Records every MISA call of one operation. Request and response maps are summaries: never credentials, never buyer
 * data. A failure that is not a [ProviderGatewayFailure] is recorded and rethrown as an ambiguous one, since MISA may
 * have received the request.
 */
class MisaCalls(
    private val accommodationId: String,
    private val einvoiceId: String?,
    private val mode: ProviderMode,
    private val clock: Clock,
) {
    val attempts = mutableListOf<ProviderAttempt>()

    fun <T> call(
        action: ProviderAction,
        request: Map<String, Any?>,
        response: (T) -> Map<String, Any?> = { emptyMap() },
        failedWhen: (T) -> String? = { null },
        block: () -> T,
    ): T {
        val result =
            try {
                block()
            } catch (failure: ProviderGatewayFailure) {
                attempts += attempt(action, ProviderAttemptStatus.FAILED, request, emptyMap(), failure.code, failure.message)
                throw failure
            } catch (failure: RuntimeException) {
                attempts += attempt(action, ProviderAttemptStatus.FAILED, request, emptyMap(), UNEXPECTED, UNEXPECTED_MESSAGE)
                throw ProviderGatewayFailure(UNEXPECTED, UNEXPECTED_MESSAGE, true)
            }
        val errorCode = failedWhen(result)
        attempts +=
            attempt(
                action,
                if (errorCode == null) ProviderAttemptStatus.SUCCEEDED else ProviderAttemptStatus.FAILED,
                request,
                response(result),
                errorCode,
                null,
            )
        return result
    }

    /** A step decided without calling MISA, such as the reconcile job giving up. */
    fun note(
        action: ProviderAction,
        errorCode: String,
        message: String,
    ) {
        attempts += attempt(action, ProviderAttemptStatus.FAILED, emptyMap(), emptyMap(), errorCode, message)
    }

    private fun attempt(
        action: ProviderAction,
        status: ProviderAttemptStatus,
        request: Map<String, Any?>,
        response: Map<String, Any?>,
        errorCode: String?,
        errorMessage: String?,
    ) = ProviderAttempt(
        UUID.randomUUID().toString(),
        accommodationId,
        einvoiceId,
        action,
        mode,
        status,
        request,
        response,
        errorCode?.take(200),
        errorMessage?.take(500),
        clock.instant(),
    )

    private companion object {
        const val UNEXPECTED = "MISA_REQUEST_FAILED"
        const val UNEXPECTED_MESSAGE = "MISA call failed unexpectedly"
    }
}

/** MISA connection, attempt log and per-serial serialization shared by the provider use cases. */
class MisaDesk(
    private val work: EinvoiceUnitOfWork,
    private val configs: ProviderConfigRepository,
    private val attempts: ProviderAttemptRepository,
    private val policies: EinvoicePolicies,
    private val sealer: EinvoiceSecretSealer,
    private val locks: EinvoiceProviderLocks,
    private val clock: Clock,
) {
    /** The saved connection with its credentials opened; [requireEnabled] is false only for the connection test. */
    fun connection(
        accommodationId: String,
        requireEnabled: Boolean = true,
    ): MisaConnection {
        val config = configs.find(accommodationId) ?: incomplete()
        val secretRef = config.secretRef ?: incomplete()
        if (requireEnabled && !config.enabled) {
            providerNotConfigured("The MISA connection is disabled", mapOf("providerCode" to "MISA_PROVIDER_DISABLED"))
        }
        return MisaConnection(
            config.endpoint,
            mode(accommodationId),
            config.taxCode,
            config.username,
            sealer.open(accommodationId, secretRef),
        )
    }

    fun mode(accommodationId: String) = policies.read(accommodationId).providerMode

    fun calls(
        accommodationId: String,
        einvoiceId: String?,
        mode: ProviderMode,
    ) = MisaCalls(accommodationId, einvoiceId, mode, clock)

    /** Runs the calls and always stores their attempts in a transaction of their own. */
    fun <T> run(
        calls: MisaCalls,
        block: () -> T,
    ): T =
        try {
            block()
        } finally {
            if (calls.attempts.isNotEmpty()) {
                work.execute { calls.attempts.forEach(attempts::insert) }
                calls.attempts.clear()
            }
        }

    fun <T> serialized(
        accommodationId: String,
        serial: String,
        block: () -> T,
    ): T = locks.withLock(accommodationId, serial, block)

    /** Attempt request summary of DiPMS `summarizePayload`: no buyer data. */
    fun summary(invoice: Einvoice): Map<String, Any?> =
        mapOf(
            "refId" to invoice.providerState.refId,
            "serial" to invoice.serial,
            "template" to invoice.template,
            "lineCount" to invoice.lines.size,
            "total" to invoice.total,
        )

    private fun incomplete(): Nothing =
        providerNotConfigured("The MISA connection is not configured", mapOf("providerCode" to "MISA_CREDENTIALS_INCOMPLETE"))
}
