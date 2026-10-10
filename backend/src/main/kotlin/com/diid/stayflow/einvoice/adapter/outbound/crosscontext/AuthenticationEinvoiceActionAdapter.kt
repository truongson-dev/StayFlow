package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.einvoice.application.command.EinvoiceActor
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceVerificationAction
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind

/** The action OTP flow of configuration and property; authentication stores the material only as a digest. */
class AuthenticationEinvoiceActionAdapter(
    private val request: RequestActionVerificationUseCase,
    private val consume: ConsumeActionVerificationUseCase,
) : EinvoiceActionVerification {
    override fun request(
        actor: EinvoiceActor,
        material: EinvoiceVerificationAction,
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
        actor: EinvoiceActor,
        material: EinvoiceVerificationAction,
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
                    "OTP_COOLDOWN" -> EinvoiceOperationFailureKind.COOLDOWN
                    "AUTHENTICATION_UNAVAILABLE" -> EinvoiceOperationFailureKind.UNAVAILABLE
                    "AUTHENTICATION_FAILED" -> EinvoiceOperationFailureKind.UNAUTHENTICATED
                    else -> EinvoiceOperationFailureKind.INVALID_INPUT
                }
            val code =
                when (kind) {
                    EinvoiceOperationFailureKind.COOLDOWN -> "EINVOICE_VERIFICATION_COOLDOWN"
                    EinvoiceOperationFailureKind.UNAVAILABLE -> "EINVOICE_VERIFICATION_UNAVAILABLE"
                    EinvoiceOperationFailureKind.UNAUTHENTICATED -> "AUTHENTICATION_REQUIRED"
                    else -> "EINVOICE_INVALID_INPUT"
                }
            throw EinvoiceOperationException(code, kind, "Action verification failed", retryAfterSeconds = failure.retryAfterSeconds)
        }
}
