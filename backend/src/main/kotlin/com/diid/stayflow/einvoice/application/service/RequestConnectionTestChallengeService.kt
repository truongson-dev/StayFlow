package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.RequestConnectionTestChallengeUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.application.result.ProviderChallengeResult
import com.diid.stayflow.einvoice.domain.exception.providerNotConfigured
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository

/** Sends a one-time code bound to a connection test of the stored MISA connection. */
class RequestConnectionTestChallengeService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val configs: ProviderConfigRepository,
    private val settings: ProviderSettings,
    private val verification: EinvoiceActionVerification,
) : RequestConnectionTestChallengeUseCase {
    override fun execute(query: AccommodationEinvoiceQuery) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(query.accommodationId, EinvoicePermission.PROVIDER_MANAGE, write = true)
                val stored =
                    configs.find(scope.id)?.takeIf { it.secretRef != null }
                        ?: providerNotConfigured(
                            "The MISA connection is not configured",
                            mapOf("providerCode" to "MISA_CREDENTIALS_INCOMPLETE"),
                        )
                val actor = scope.verifier()
                val material = settings.material(TEST, actor.type, actor.id, actor.accommodationId, scope.id, null, stored)
                ProviderChallengeResult(verification.request(actor, material))
            }
        }

    internal companion object {
        const val TEST = "CONNECTION_TEST"
    }
}
