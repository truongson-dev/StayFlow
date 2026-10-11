package com.diid.stayflow.property.adapter.outbound.crosscontext
import com.diid.stayflow.authentication.application.command.ActionVerificationScope
import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestRoomActivationVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.VerifyRoomActivationUseCase
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyVerificationAction
import com.diid.stayflow.property.application.port.outbound.PropertyVerificationOutcome
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind

class AuthenticationActionAdapter(
    private val request: RequestActionVerificationUseCase,
    private val consume: ConsumeActionVerificationUseCase,
    private val requestActivate: RequestRoomActivationVerificationUseCase,
    private val verifyActivate: VerifyRoomActivationUseCase,
) : PropertyActionVerification {
    override fun request(
        actor: PropertyActor,
        material: PropertyVerificationAction,
    ): String =
        translate {
            request
                .execute(
                    RequestActionVerificationCommand(
                        actorCode(actor.kind),
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).challengeId
        }

    override fun consume(
        actor: PropertyActor,
        material: PropertyVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean =
        translate {
            consume
                .execute(
                    ConsumeActionVerificationCommand(
                        actorCode(actor.kind),
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        challengeId,
                        code,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).accepted
        }

    override fun requestActivate(
        actor: PropertyActor,
        material: PropertyVerificationAction,
    ): String =
        translate {
            requestActivate
                .execute(
                    RequestActionVerificationCommand(
                        actorCode(actor.kind),
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                ).challengeId
        }

    override fun verifyActivate(
        actor: PropertyActor,
        material: PropertyVerificationAction,
        challengeId: String?,
        code: String?,
    ): PropertyVerificationOutcome =
        translate {
            val result =
                verifyActivate.execute(
                    ConsumeActionVerificationCommand(
                        actorCode(actor.kind),
                        actor.id,
                        actor.accommodationId,
                        material.binding,
                        challengeId.orEmpty(),
                        code.orEmpty(),
                        scope = ActionVerificationScope(material.operation, material.targetId),
                    ),
                )
            PropertyVerificationOutcome(
                result.accepted,
                if (challengeId == null &&
                    code == null
                ) {
                    "ACTION_VERIFICATION_REQUIRED"
                } else {
                    "ACTION_VERIFICATION_FAILED"
                },
            )
        }

    private fun <T> translate(block: () -> T): T =
        try {
            block()
        } catch (failure: ActionVerificationException) {
            val kind =
                when (failure.code) {
                    "OTP_COOLDOWN" -> PropertyFailureKind.COOLDOWN
                    "AUTHENTICATION_UNAVAILABLE" -> PropertyFailureKind.UNAVAILABLE
                    "AUTHENTICATION_FAILED", "UNAUTHENTICATED", "WORK_SHIFT_ENDED" -> PropertyFailureKind.UNAUTHENTICATED
                    else -> PropertyFailureKind.INVALID_INPUT
                }
            val code =
                when (kind) {
                    PropertyFailureKind.COOLDOWN -> "PROPERTY_VERIFICATION_COOLDOWN"
                    PropertyFailureKind.UNAVAILABLE -> "PROPERTY_VERIFICATION_UNAVAILABLE"
                    PropertyFailureKind.UNAUTHENTICATED -> "AUTHENTICATION_REQUIRED"
                    else -> "PROPERTY_INVALID_INPUT"
                }
            throw PropertyFailure(code, kind, "Action verification failed", failure.retryAfterSeconds)
        }

    private fun actorCode(kind: PropertyActorKind): String =
        when (kind) {
            PropertyActorKind.ADMIN -> "ADMIN"
            PropertyActorKind.OWNER -> "OWNER"
            PropertyActorKind.AGENCY -> "AGENCY"
            PropertyActorKind.STAFF -> "STAFF"
            PropertyActorKind.GUEST -> "GUEST"
        }
}
