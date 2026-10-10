package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.VerifiedConnectionTestCommand
import com.diid.stayflow.einvoice.application.port.inbound.TestProviderConnectionUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.application.result.ConnectionTestResult
import com.diid.stayflow.einvoice.application.result.ProviderTemplateResult
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailureKind
import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.exception.providerError
import com.diid.stayflow.einvoice.domain.exception.providerNotConfigured
import com.diid.stayflow.einvoice.domain.model.ProviderAction
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository

/** Signs in to MISA with the stored connection and lists its invoice templates. */
class TestProviderConnectionService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val configs: ProviderConfigRepository,
    private val settings: ProviderSettings,
    private val verification: EinvoiceActionVerification,
    private val desk: MisaDesk,
    private val gateway: EinvoiceProviderGateway,
) : TestProviderConnectionUseCase {
    override fun execute(command: VerifiedConnectionTestCommand) =
        einvoiceOperation {
            val verified =
                work.execute transaction@{
                    val scope = access.require(command.accommodationId, EinvoicePermission.PROVIDER_MANAGE, write = true)
                    val actor = scope.verifier()
                    val stored = configs.find(scope.id)
                    val binding =
                        settings.material(
                            RequestConnectionTestChallengeService.TEST,
                            actor.type,
                            actor.id,
                            actor.accommodationId,
                            scope.id,
                            null,
                            stored,
                        )
                    stored
                        ?: providerNotConfigured(
                            "The MISA connection is not configured",
                            mapOf("providerCode" to "MISA_CREDENTIALS_INCOMPLETE"),
                        )
                    if (binding !=
                        settings.material(
                            RequestConnectionTestChallengeService.TEST,
                            actor.type,
                            actor.id,
                            actor.accommodationId,
                            scope.id,
                            null,
                            configs.find(scope.id, lock = true),
                        )
                    ) {
                        conflict("The MISA connection changed during the connection test", "EINVOICE_STALE_VERIFICATION")
                    }
                    scope to desk.connection(scope.id, requireEnabled = false)
                }
            val (scope, connection) = verified
            val year = scope.accommodation.today(access.now()).year
            val calls = desk.calls(scope.id, null, connection.mode)
            val templates =
                try {
                    desk.run(calls) {
                        calls.call(ProviderAction.CONNECTION_TEST, mapOf("year" to year), { mapOf("templateCount" to it.size) }) {
                            gateway.templates(connection, year)
                        }
                    }
                } catch (failure: ProviderGatewayFailure) {
                    providerError(failure.code, failure.message ?: failure.code)
                }
            ConnectionTestResult(true, templates.map { ProviderTemplateResult(it.serial, it.template, it.name) })
        }
}
