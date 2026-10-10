package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.VerifiedProviderConfigCommand
import com.diid.stayflow.einvoice.application.port.inbound.SaveProviderConfigUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSecretSealer
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.result.ProviderConfigResult
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailureKind
import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.model.ProviderConfig
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository
import java.util.UUID

/**
 * Stores the MISA connection after the one-time code; new credentials are sealed into `secret_ref`, omitted ones keep
 * the stored secret. A rejected code still commits the failed attempt.
 */
class SaveProviderConfigService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val configs: ProviderConfigRepository,
    private val settings: ProviderSettings,
    private val verification: EinvoiceActionVerification,
    private val sealer: EinvoiceSecretSealer,
    private val audit: EinvoiceAudit,
) : SaveProviderConfigUseCase {
    override fun execute(command: VerifiedProviderConfigCommand) =
        einvoiceOperation {
            val input = settings.validate(command.config)
            val saved =
                work.execute transaction@{
                    val scope = access.require(command.config.accommodationId, EinvoicePermission.PROVIDER_MANAGE, write = true)
                    val actor = scope.verifier()
                    val before = configs.find(scope.id)
                    val binding =
                        settings.material(
                            RequestProviderConfigChallengeService.SAVE,
                            actor.type,
                            actor.id,
                            actor.accommodationId,
                            scope.id,
                            input,
                            before,
                        )
                    if (!verification.consume(actor, binding, command.challengeId, command.code)) return@transaction null
                    val locked = configs.find(scope.id, lock = true)
                    if (binding !=
                        settings.material(
                            RequestProviderConfigChallengeService.SAVE,
                            actor.type,
                            actor.id,
                            actor.accommodationId,
                            scope.id,
                            input,
                            locked,
                        )
                    ) {
                        conflict("The MISA connection changed during verification", "EINVOICE_STALE_VERIFICATION")
                    }
                    settings.requireSecret(input, locked)
                    val config =
                        ProviderConfig(
                            locked?.id ?: UUID.randomUUID().toString(),
                            scope.id,
                            input.endpoint,
                            input.enabled,
                            input.taxCode,
                            input.username,
                            input.secret?.let { sealer.seal(scope.id, it) } ?: locked?.secretRef,
                            locked?.createdAt ?: scope.now,
                            scope.now,
                        )
                    configs.save(config)
                    audit.record(
                        EinvoiceAuditEvent(
                            scope.id,
                            "einvoice.provider.updated",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "integration_config",
                            config.id,
                            scope.now,
                            before =
                                mapOf("enabled" to locked?.enabled),
                            after = mapOf("enabled" to config.enabled),
                            details =
                                mapOf(
                                    "credentialsChanged" to (input.secret != null),
                                    "connectionChanged" to
                                        (
                                            locked?.endpoint != config.endpoint || locked?.username != config.username ||
                                                locked?.taxCode != config.taxCode
                                        ),
                                ),
                        ),
                    )
                    settings.result(config)
                }
            saved ?: verificationFailed()
        }

    private fun verificationFailed(): ProviderConfigResult =
        throw EinvoiceFailure("ACTION_VERIFICATION_FAILED", EinvoiceFailureKind.VERIFICATION_FAILED, "Action verification failed")
}
