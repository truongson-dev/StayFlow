package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.ProviderConfigCommand
import com.diid.stayflow.einvoice.application.port.inbound.RequestProviderConfigChallengeUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.result.ProviderChallengeResult
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository

/** Sends a one-time code bound to exactly this change of the MISA connection. */
class RequestProviderConfigChallengeService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val configs: ProviderConfigRepository,
    private val settings: ProviderSettings,
    private val verification: EinvoiceActionVerification,
) : RequestProviderConfigChallengeUseCase {
    override fun execute(command: ProviderConfigCommand) =
        einvoiceOperation {
            val input = settings.validate(command)
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.PROVIDER_MANAGE, write = true)
                val stored = configs.find(scope.id)
                settings.requireSecret(input, stored)
                val actor = scope.verifier()
                val material = settings.material(SAVE, actor.type, actor.id, actor.accommodationId, scope.id, input, stored)
                ProviderChallengeResult(verification.request(actor, material))
            }
        }

    internal companion object {
        const val SAVE = "SAVE"
    }
}
