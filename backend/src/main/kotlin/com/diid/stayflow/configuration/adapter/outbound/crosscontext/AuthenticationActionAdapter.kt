package com.diid.stayflow.configuration.adapter.outbound.crosscontext
import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationActionVerification
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationVerificationAction
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind

class AuthenticationActionAdapter(
    private val request: RequestActionVerificationUseCase,
    private val consume: ConsumeActionVerificationUseCase,
) : ConfigurationActionVerification {
    override fun request(
        actor: ConfigurationActor,
        material: ConfigurationVerificationAction,
    ): String =
        translate {
            request
                .execute(
                    RequestActionVerificationCommand(
                        actor.type,
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).challengeId
        }

    override fun consume(
        actor: ConfigurationActor,
        material: ConfigurationVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean =
        translate {
            consume
                .execute(
                    ConsumeActionVerificationCommand(
                        actor.type,
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        challengeId,
                        code,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).accepted
        }

    private fun <T> translate(block: () -> T): T =
        try {
            block()
        } catch (failure: ActionVerificationException) {
            val kind =
                when (failure.code) {
                    "OTP_COOLDOWN" -> ConfigurationFailureKind.COOLDOWN
                    "AUTHENTICATION_UNAVAILABLE" -> ConfigurationFailureKind.UNAVAILABLE
                    "AUTHENTICATION_FAILED" -> ConfigurationFailureKind.UNAUTHENTICATED
                    else -> ConfigurationFailureKind.INVALID_INPUT
                }
            val code =
                when (kind) {
                    ConfigurationFailureKind.COOLDOWN -> "CONFIGURATION_VERIFICATION_COOLDOWN"
                    ConfigurationFailureKind.UNAVAILABLE -> "CONFIGURATION_VERIFICATION_UNAVAILABLE"
                    ConfigurationFailureKind.UNAUTHENTICATED -> "AUTHENTICATION_REQUIRED"
                    else -> "CONFIGURATION_INVALID_INPUT"
                }
            throw ConfigurationFailure(code, kind, "Action verification failed", failure.retryAfterSeconds)
        }
}
